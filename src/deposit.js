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
const PUBLIC_FIELDS = ['format', 'title', 'authors', 'statement', 'theorems', 'lean', 'unlock'];
const MAX_PAYLOAD = 8 * 1024 * 1024;
const MIN_PAYLOAD = 64 * 1024;

const encode = (value) => new TextEncoder().encode(JSON.stringify(value, null, 2) + '\n');
const decode = (bytes) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
  const publicPart = Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, { format: FORMAT, ...fields }[k]]));
  const problems = [...publicProblems(publicPart), ...fileProblems(files)];
  if (problems.length) throw new Error(problems.join('\n'));

  // The public part is sealed in as well, so nobody can republish the file under another name.
  const content = encode({ public: publicPart, files });
  if (content.length > MAX_PAYLOAD) throw new Error('the proof is larger than 8 MiB');
  const payload = new Uint8Array(paddedLength(content.length)).fill(0x20); // spaces: still valid JSON
  payload.set(content);

  const encrypter = new Encrypter();
  encrypter.addRecipient({ wrapFileKey: (key) => [wrapKey(roundOf(publicPart), key)] });
  const sealed = await encrypter.encrypt(payload);

  const record = encode({ ...publicPart, sealed: { sha256: bytesToHex(sha256(sealed)), size: sealed.length } });
  return { id: idOf(record), record, sealed };
}

// ---------------------------------------------------------------- check

// Everything that can be verified before the unlock time. Returns a list of problems.
// It cannot tell whether the sealed content is a proof, or anything at all: only time can.
export function check(record, sealed) {
  let r;
  try { r = decode(record); } catch { return ['record.json is not valid JSON']; }
  if (!same(Object.keys(r ?? {}), [...PUBLIC_FIELDS, 'sealed'])) return ['record.json has the wrong fields'];
  if (!same([...encode(r)], [...record])) return ['record.json is not in canonical form'];
  const problems = publicProblems(r);
  if (problems.length) return problems;

  if (!same(r.sealed, { sha256: bytesToHex(sha256(sealed)), size: sealed.length })) {
    problems.push('sealed.age is not the file named in record.json');
  }
  // Exactly one lock, on the right network, for the right round, and nothing else in the header.
  const header = new TextDecoder('latin1').decode(sealed.slice(0, 512));
  const lock = /^age-encryption\.org\/v1\n-> tlock (\d+) (\w+)\n(?:[\w+/]{64}\n){2}[\w+/]{43}\n--- /.exec(header);
  if (!lock || lock[1] !== String(roundOf(r)) || lock[2] !== CHAIN) {
    problems.push('sealed.age is not locked to the unlock time in record.json');
  }
  return problems;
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
  need(t > GENESIS && new Date(t * 1000).toISOString().replace('.000', '') === p.unlock,
    'unlock must be a UTC time such as 2027-03-01T00:00:00Z');
  need(text(p.statement, 100_000), 'statement is missing, too long, or has hidden characters');
  if (problems.length === 0) problems.push(...statementProblems(p.statement, p.theorems));
  return problems;
}

// Characters that make text display differently from what it says (the "Trojan Source" trick).
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;

// The statement is what the world reads during the wait, so it must be plain Lean that means what
// it appears to mean. This is a tripwire for customised syntax, not a substitute for a reader.
const CUSTOM = /\b(\w*elab\w*|\w*macro\w*|\w*syntax\w*|notation3?|infix[lr]?|prefix|postfix|run_\w+|binder_predicate|\w*initialize|\w*simproc|unsafe|extern|implemented_by|axiom)\b|#(eval|exit)\b/;
function statementProblems(statement, theorems) {
  const problems = theorems.filter((name) => !statement.includes(name.split('.').pop()))
    .map((name) => `statement does not mention ${name}`);
  const custom = CUSTOM.exec(statement);
  if (custom) problems.push(`statement must be plain Lean, but contains "${custom[0]}" (even in a comment)`);
  for (const [, name] of statement.matchAll(/\bimport\s+(\S+)/g)) {
    if (!/^Mathlib(\.\w+)*$/.test(name)) problems.push(`statement may import only Mathlib, not "${name}"`);
  }
  return problems;
}

// File names are checked because they are later written to disk beside trusted files.
const FILE_NAME = /^(Solution(\/\w+)*\.lean|[\w-]+\.(md|tex|txt|bib))$/;
function fileProblems(files) {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) return ['files must map names to text'];
  const problems = Object.entries(files)
    .filter(([name, text]) => !FILE_NAME.test(name) || typeof text !== 'string')
    .map(([name]) => `file not allowed: ${name}`);
  if (typeof files['Solution.lean'] !== 'string') problems.push('Solution.lean is missing');
  return problems;
}

// ---------------------------------------------------------------- open

// Needs a deposit that passes `check` and a signature that passes `isBeacon`. The outcome is then
// a fixed function of public data: everyone who opens a deposit reaches the same result.
export async function open(record, sealed, signature) {
  const problems = check(record, sealed);
  if (problems.length) throw new Error(problems.join('\n'));
  const failed = (reason) => ({ outcome: 'unopenable', reason, files: {} });

  let content;
  try {
    const decrypter = new Decrypter();
    decrypter.addIdentity({ unwrapFileKey: ([stanza]) => unwrapKey(stanza, signature) });
    content = decode(await decrypter.decrypt(sealed));
  } catch (error) { return failed(`does not decrypt: ${error.message}`); }

  const { sealed: _, ...publicPart } = decode(record);
  if (!same(content?.public, publicPart)) return failed('was sealed under a different record');
  const bad = fileProblems(content.files);
  if (bad.length) return failed(bad.join('; '));
  return { outcome: 'opened', reason: '', files: content.files };
}
