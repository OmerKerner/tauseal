// The deposit. Two files, published together the moment a proof is sealed:
//
//   record.json   public:  who claims what, stated in Lean, and when it opens
//   sealed.age    locked:  the proof, encrypted to that time
//
// `seal` makes them, `check` says what can be known before the time, `open` ends the wait.
// This file does no input or output, so it runs unchanged in browsers and in Node.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { Decrypter, Encrypter } from 'age-encryption';
import { CHAIN, GENESIS, roundAt } from './drand.js';
import { unwrapKey, wrapKey } from './tlock.js';

export const FORMAT = 'tauseal/1';
export const MAX_WAIT_DAYS = 90; // the longest wait this archive accepts in new deposits
const PUBLIC_FIELDS = ['format', 'title', 'authors', 'statement', 'theorems', 'lean', 'unlock'];
const MIN_PAYLOAD = 64 * 1024;
const MAX_PAYLOAD = 8 * 1024 * 1024;
const MAX_SEALED = MAX_PAYLOAD + 4096; // encryption adds a header and 16 bytes per 64 KiB
const MAX_RECORD = 1024 * 1024;

const toText = (value) => JSON.stringify(value, null, 2) + '\n';
const toBytes = (text) => new TextEncoder().encode(text);
const fromBytes = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const pick = (r) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, r?.[k]]));
const seconds = (iso) => Date.parse(iso) / 1000;

export const idOf = (record) => bytesToHex(sha256(record)).slice(0, 32);
export const roundOf = (publicPart) => roundAt(seconds(publicPart.unlock));

// Round the length up to a power of two, so a sealed file reveals only its rough size.
export function paddedLength(length) {
  let size = MIN_PAYLOAD;
  while (size < length) size *= 2;
  return size;
}

// ---------------------------------------------------------------- seal

export async function seal(fields, files) {
  const publicPart = pick({ format: FORMAT, ...fields });
  const problems = [...publicProblems(publicPart), ...fileProblems(files)];
  if (!problems.length) problems.push(...sourceProblems(publicPart, files));
  if (problems.length) throw new Error(problems.join('\n'));

  // The public part is sealed in as well, so nobody can republish the file under another name.
  const content = toBytes(toText({ public: publicPart, files }));
  if (content.length > MAX_PAYLOAD) throw new Error('the proof is larger than 8 MiB');
  const payload = new Uint8Array(paddedLength(content.length)).fill(0x20); // pad with spaces
  payload.set(content);

  const encrypter = new Encrypter();
  encrypter.addRecipient({ wrapFileKey: (key) => [wrapKey(roundOf(publicPart), key)] });
  const sealed = await encrypter.encrypt(payload);
  const record = toBytes(recordText(publicPart, sealed));
  return { id: idOf(record), record, sealed };
}

// The one valid text of record.json for this public part and this sealed file.
const recordText = (publicPart, sealed) =>
  toText({ ...publicPart, sealed: { sha256: bytesToHex(sha256(sealed)), size: sealed.length } });

// ---------------------------------------------------------------- check

// Everything that can be verified before the unlock time. Returns a list of problems.
// It cannot tell whether the sealed content is a proof, or anything at all: only time can.
export function check(record, sealed) {
  const { publicPart, problems } = readRecord(record);
  if (problems.length) return problems;
  if (sealed.length > MAX_SEALED) return ['sealed.age is too large'];

  if (fromBytes(record) !== recordText(publicPart, sealed)) {
    problems.push('record.json does not name this sealed.age, or is not in canonical form');
  }
  // Exactly one lock, on the right network, for the right round, and nothing else in the header.
  const header = new TextDecoder('latin1').decode(sealed.slice(0, 512));
  const lock = /^age-encryption\.org\/v1\n-> tlock (\d+) (\w+)\n(?:[\w+/]{64}\n){2}[\w+/]{43}\n--- /.exec(header);
  if (!lock || lock[1] !== String(roundOf(publicPart)) || lock[2] !== CHAIN) {
    problems.push('sealed.age is not locked to the unlock time in record.json');
  }
  return problems;
}

// The part of `check` that needs only the record.
export function readRecord(record) {
  if (record.length > MAX_RECORD) return { problems: ['record.json is too large'] };
  try {
    const publicPart = pick(JSON.parse(fromBytes(record)));
    return { publicPart, problems: publicProblems(publicPart) };
  } catch { return { problems: ['record.json is not valid JSON'] }; }
}

function publicProblems(p) {
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  const text = (s, max) => typeof s === 'string' && s.trim() !== '' && s.length <= max && !HIDDEN.test(s);
  const list = (a, max, ok) => Array.isArray(a) && a.length > 0 && a.length <= max && a.every(ok);

  need(p.format === FORMAT, `format must be ${FORMAT}`);
  need(text(p.title, 300), 'title is missing, too long, or has hidden characters');
  need(list(p.authors, 100, (a) => text(a, 200)), 'authors must be a list of names');
  need(list(p.theorems, 20, (t) => text(t, 200) && /^[\p{L}_][\p{L}\p{N}_'.]*$/u.test(t)), 'theorems must be a list of Lean names');
  need(typeof p.lean === 'string' && /^v4\.(3[5-9]|[4-9]\d|\d{3})\.\d{1,2}$/.test(p.lean), 'lean must be a release from v4.35.0 on');
  const t = typeof p.unlock === 'string' ? seconds(p.unlock) : NaN;
  need(Number.isInteger(t) && t > GENESIS && new Date(t * 1000).toISOString().replace('.000', '') === p.unlock,
    'unlock must be a UTC time such as 2027-03-01T00:00:00Z');
  need(text(p.statement, 100_000), 'statement is missing, too long, or has hidden characters');
  if (problems.length === 0) problems.push(...statementProblems(p.statement, p.theorems));
  return problems;
}

// Characters that are invisible or make text display differently from what it says.
const HIDDEN = /[^\P{Cc}\n\t]|[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164\uffa0]/u;

// The statement is what the world reads during the wait, so it must be plain Lean that means what
// it appears to mean. This is a tripwire for customised syntax, not a substitute for a reader.
const CUSTOM = /\b(Lean|\w*[pP]arser\w*|\w*elab\w*|\w*macro\w*|\w*syntax\w*|notation3?|infix[lr]?|prefix|postfix|run_\w+|binder_predicate|\w*initialize|\w*simproc|unsafe|extern|implemented_by|axiom)\b|#(eval|exit)\b/;
function statementProblems(statement, theorems) {
  const problems = theorems.filter((name) => !statement.includes(name.split('.').pop()))
    .map((name) => `statement does not mention ${name}`);
  // Otherwise a hard theorem could be displayed while only an easy one is judged.
  if ((statement.match(/\bsorry\b/g) ?? []).length !== theorems.length) {
    problems.push('statement must contain "sorry" exactly once for each theorem listed');
  }
  const custom = CUSTOM.exec(statement);
  if (custom) problems.push(`statement must be plain Lean, but contains "${custom[0]}" (even in a comment)`);
  for (const [, name] of statement.matchAll(/\bimport\b\s*(\S*)/g)) {
    if (!/^Mathlib(\.\w+)*$/.test(name)) problems.push(`statement may import only Mathlib, not "${name}"`);
  }
  return problems;
}

// File names are checked because the files are later written to disk, on any operating system.
const FILE_NAME = /^(Solution(\/\w+)*\.lean|formalization\.yaml|LICENSE|[\w-]+\.(md|tex|txt|bib))$/;
const RESERVED = /(^|\/)(con|prn|aux|nul|com\d|lpt\d)\./i; // names Windows cannot store
function fileProblems(files) {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) return ['files must map names to text'];
  const names = Object.keys(files);
  const problems = names
    .filter((n) => n.length > 100 || !FILE_NAME.test(n) || RESERVED.test(n) || typeof files[n] !== 'string')
    .map((n) => `file not allowed: ${n.slice(0, 100)}`);
  if (names.length > 100) return ['more than 100 files'];
  if (new Set(names.map((n) => n.toLowerCase())).size < names.length) problems.push('file names differ only in case');
  if (typeof files['Solution.lean'] !== 'string') problems.push('Solution.lean is missing');
  return problems;
}

// What the Palomar registry asks of Lean sources. It is checked before sealing, because afterwards
// nobody can repair the proof without breaking the seal. Older deposits need not satisfy it.
export function sourceProblems(publicPart, files = {}) {
  const sources = { 'the statement': publicPart.statement, ...files };
  const names = Object.keys(sources).filter((n) => n === 'the statement' || n.endsWith('.lean'));
  const lines = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  const problems = names.filter((n) => !isModule(sources[n]))
    .map((n) => `${n} must begin with "module" (only plain comments may come before it)`);
  problems.push(...names.filter((n) => lines(sources[n]) > 10_000).map((n) => `${n} has more than 10,000 lines`));
  if (lines(publicPart.statement) > 1000 || toBytes(publicPart.statement).length > 100 * 1024) {
    problems.push('the statement must be at most 1,000 lines and 100 KiB');
  }
  // Mathlib is made available only if the public statement asks for it.
  if (!IMPORTS_MATHLIB.test(publicPart.statement) && names.some((n) => IMPORTS_MATHLIB.test(sources[n]))) {
    problems.push('the proof imports Mathlib, so the statement must import it too');
  }
  return problems;
}
export const IMPORTS_MATHLIB = /\bimport\s+Mathlib/;
const isModule = (text) => /^module(?![\w.'!?])/.test(text.replace(/^(?:[ \r\n]|--.*|\/-(?![-!])(?:(?!-\/)[^])*-\/)*/, ''));

// ---------------------------------------------------------------- open

// Needs a deposit that passes `check` and a signature that passes `isBeacon`. The outcome is then
// a fixed function of public data: everyone who opens a deposit reaches the same result.
export async function open(record, sealed, signature) {
  const problems = check(record, sealed);
  if (problems.length) throw new Error(problems.join('\n'));
  const failed = (reason) => ({ outcome: 'unopenable', reason, files: {} });

  let text, files;
  try {
    const decrypter = new Decrypter();
    decrypter.addIdentity({ unwrapFileKey: ([stanza]) => unwrapKey(stanza, signature) });
    text = fromBytes(await decrypter.decrypt(sealed));
    files = JSON.parse(text).files;
  } catch { return failed('does not decrypt to a deposit'); }

  const bad = fileProblems(files);
  if (bad.length) return failed(bad.join('; '));
  // The content must be exactly what `seal` would have written for this record and these files.
  if (text.trimEnd() + '\n' !== toText({ public: readRecord(record).publicPart, files })) {
    return failed('was sealed under a different record');
  }
  return { outcome: 'opened', reason: '', files };
}
