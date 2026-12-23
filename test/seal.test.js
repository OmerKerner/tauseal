// Run with `npm test`. Everything here is offline: the beacon used is a real, past one.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { check, open, paddedLength, roundOf, seal, sourceProblems } from '../src/deposit.js';
import { wrapKey } from '../src/tlock.js';
import { buildFiles, unseal, verdictOf } from '../src/verify.js';
import { Encrypter } from 'age-encryption';
import { isBeacon, roundAt, timeOf } from '../src/drand.js';

const BEACON = JSON.parse(await readFile(new URL('beacon.json', import.meta.url)));
const signature = bls.G1.Point.fromBytes(hexToBytes(BEACON.signature));
const iso = (t) => new Date(t * 1000).toISOString().replace('.000', '');
const FIELDS = {
  title: 'One and one', authors: ['A. Turing'], theorems: ['one_add_one'], lean: 'v4.37.1',
  statement: 'module\npublic theorem one_add_one : 1 + 1 = 2 := sorry\n', unlock: iso(timeOf(BEACON.round)),
};
const FILES = {
  'Solution.lean': 'module\npublic theorem one_add_one : 1 + 1 = 2 := rfl\n', 'notes.md': '∀ ε > 0\n',
  'formalization.yaml': 'version: "v0.4"\n', LICENSE: 'Apache License\n',
};
const deposit = await seal(FIELDS, FILES);
const edit = (record, change) => {
  const r = JSON.parse(new TextDecoder().decode(record));
  change(r);
  return new TextEncoder().encode(JSON.stringify(r, null, 2) + '\n');
};

test('a deposit checks, and opens to exactly what was sealed', async () => {
  assert.equal(roundOf(FIELDS), BEACON.round);
  assert.deepEqual(check(deposit.record, deposit.sealed), []);
  assert.deepEqual(await open(deposit.record, deposit.sealed, signature), { outcome: 'opened', reason: '', files: FILES });
});

test('only the right beacon counts, and only it opens the seal', async () => {
  assert.ok(isBeacon(BEACON.round, signature));
  assert.ok(!isBeacon(BEACON.round + 1, signature));
  assert.throws(() => isBeacon(BEACON.round, bls.G1.Point.ZERO)); // fetchBeacon treats this as a bad relay
  assert.equal((await open(deposit.record, deposit.sealed, signature.double())).outcome, 'unopenable');
});

test('a thief who republishes a sealed file under another name is exposed', async () => {
  const stolen = edit(deposit.record, (r) => { r.authors = ['M. Allory']; });
  assert.deepEqual(check(stolen, deposit.sealed), []); // cannot be seen before the time...
  const { outcome, reason } = await open(stolen, deposit.sealed, signature);
  assert.equal(outcome, 'unopenable'); // ...and cannot be hidden after it
  assert.match(reason, /different record/);
});

test('every changed byte of the sealed file is caught', async () => {
  for (const at of [0, 30, 100, 200, 300, 400, 5000, deposit.sealed.length - 1]) {
    const sealed = deposit.sealed.slice();
    sealed[at] ^= 1;
    assert.notDeepEqual(check(deposit.record, sealed), [], `byte ${at}`);
    // Even if the record is rewritten to match, the content no longer decrypts.
    const record = edit(deposit.record, (r) => { r.sealed.sha256 = bytesToHex(sha256(sealed)); });
    if (check(record, sealed).length === 0) {
      assert.equal((await open(record, sealed, signature)).outcome, 'unopenable', `byte ${at}`);
    }
  }
});

test('a deposit whose lock does not match its stated unlock time is refused', () => {
  const later = edit(deposit.record, (r) => { r.unlock = iso(timeOf(BEACON.round + 100)); });
  assert.match(check(later, deposit.sealed).join(), /not locked to the unlock time/);
});

test('ambiguous or altered records are refused', () => {
  const s = new TextDecoder().decode(deposit.record);
  const bytes = (t) => new TextEncoder().encode(t);
  for (const bad of ['', 'null', '[]', '{}', s + ' ', s.replace('{', '{ "title": "x",'), s.replace('"format"', '"Format"')]) {
    assert.notDeepEqual(check(bytes(bad), deposit.sealed), [], bad.slice(0, 40));
  }
});

test('statements that could mislead a reader are refused', async () => {
  for (const statement of [
    'import Lean\ntheorem x : True := sorry', 'import Mathlib import Evil\n', 'macro "x" : term => `(1)',
    'local notation "ℝ" => Nat', '#eval 1',
    'import/- plain -/Solution.Basic\ntheorem one_add_one : 1 = 1 := sorry',
    'import Mathlib\n@[term_parser high] def p := 1\ntheorem one_add_one : 1 = 1 := sorry',
    'open Lean in\ntheorem one_add_one : 1 = 1 := sorry',
    'theorem goldbach : 1 = 1 := sorry\ntheorem one_add_one : True := sorry', // only the easy one is listed
    'theorem one_add_one : \u00ad1 = 1 := sorry', 'theorem one_add_one : \u31641 = 1 := sorry', 'axiom cheat : False', 'elab_rules : term', 'theorem x : \u202e1 = 1 := sorry', '',
  ]) await assert.rejects(seal({ ...FIELDS, statement: `module\n${statement}` }, FILES), /statement/, statement);
  await seal({ ...FIELDS, statement: FIELDS.statement.replace('\n', '\npublic import Mathlib\nimport Mathlib.Data.Nat.Prime.Basic\n') }, FILES);
});

test('file names that could overwrite trusted files are refused', async () => {
  for (const name of ['../x.md', 'Challenge.lean', 'lakefile.lean', 'lakefile.toml', 'lean-toolchain', '/etc/x.txt',
    'Solution/../Challenge.lean', 'a\\b.md', 'comparator.json', '.hidden.md', 'Solution.lean/x.md',
    'aux.md', 'Solution/CON.lean', `${'a'.repeat(200)}.md`, 'NOTES.md']) {
    await assert.rejects(seal(FIELDS, { ...FILES, [name]: '' }), /file not allowed|differ only in case/, name);
  }
  await seal(FIELDS, { ...FILES, 'Solution/Lemma1.lean': 'module\n', 'paper.tex': '' });
  await assert.rejects(seal(FIELDS, { 'notes.md': '' }), /Solution.lean is missing/);
});

test('sources that the Palomar registry would refuse are not sealed', async () => {
  const start = (text) => sourceProblems({ statement: text }).length === 0;
  for (const good of ['module', 'module\npublic import Mathlib', '/- Copyright -/\n-- note\n\nmodule\n', '/-\nA /B\n-/ module']) assert.ok(start(good), good);
  for (const bad of ['', 'import Mathlib', 'theorem x : 1 = 1', 'modules', 'module.x', '/-- doc -/\nmodule', '/-! doc -/\nmodule', '/- module\n', '-- module'])
    assert.ok(!start(bad), bad);
  await assert.rejects(seal(FIELDS, { ...FILES, 'Solution/A.lean': 'def x := 1\n' }), /Solution\/A.lean must begin with "module"/);
  await assert.rejects(seal(FIELDS, { 'Solution.lean': 'module\npublic import Mathlib\n' }), /must import it too/);
  assert.match(sourceProblems(FIELDS, { 'Solution.lean': 'module\n'.repeat(10_001) }).join(), /10,000 lines/);
  assert.match(sourceProblems({ statement: 'module\n'.repeat(1001) }).join(), /1,000 lines/);
  assert.match(sourceProblems({ statement: 'module\n--' + '∀'.repeat(40_000) }).join(), /100 KiB/);
});

test('deposits sealed before the module rule still check', async () => {
  const dir = new URL('../deposits/1c7062aefb3beac4f15fde5ce516dcfe/', import.meta.url);
  const [record, sealed] = await Promise.all(['record.json', 'sealed.age'].map(async (n) => new Uint8Array(await readFile(new URL(n, dir)))));
  assert.deepEqual(check(record, sealed), []);
});

test('the project built around a proof is exact, and comes from the public part alone', async () => {
  const { publicPart, files } = await unseal(deposit.record, deposit.sealed, BEACON.signature);
  assert.deepEqual(files, FILES);
  const plain = buildFiles(publicPart);
  assert.equal(plain['lean-toolchain'], 'leanprover/lean4:v4.37.1\n');
  assert.deepEqual(JSON.parse(plain['comparator.json']).theorem_names, ['one_add_one']);
  assert.doesNotMatch(plain['lakefile.toml'], /mathlib/);
  assert.match(buildFiles({ ...publicPart, statement: 'module\npublic import Mathlib\n' })['lakefile.toml'], /mathlib4\.git"\nrev = "v4\.37\.1"/);
});

test('arithmetic agrees with the Lean definitions proved correct in formal/', async () => {
  const vectors = JSON.parse(await readFile(new URL('vectors.json', import.meta.url)));
  assert.ok(vectors.roundAt.length > 20 && vectors.paddedLength.length > 20);
  for (const [t, round] of vectors.roundAt) assert.equal(roundAt(t), round);
  for (const [n, size] of vectors.paddedLength) assert.equal(paddedLength(n), size);
});

test('unlock times are whole seconds, as the proofs assume', async () => {
  await assert.rejects(seal({ ...FIELDS, unlock: '2027-01-01T00:00:00.500Z' }, FILES), /UTC time/);
});

// A deposit made by someone who does not use our sealer.
async function forge(payload) {
  const encrypter = new Encrypter();
  encrypter.addRecipient({ wrapFileKey: (key) => [wrapKey(BEACON.round, key)] });
  const sealed = await encrypter.encrypt(payload);
  return [edit(deposit.record, (r) => { r.sealed = { sha256: bytesToHex(sha256(sealed)), size: sealed.length }; }), sealed];
}

test('hostile content opens to one definite outcome, and never crashes', async () => {
  const { sealed: _, ...pub } = JSON.parse(new TextDecoder().decode(deposit.record));
  const deep = '['.repeat(200_000) + ']'.repeat(200_000);
  const many = Object.fromEntries([...Array(200)].map((_, i) => [`n${i}.md`, '']));
  for (const payload of ['', 'null', '{}', 'not json', `{"public": ${deep}, "files": {"Solution.lean": ""}}`, `{"files": ${deep}}`,
    JSON.stringify({ public: pub, files: FILES }), JSON.stringify({ public: pub, files: { ...FILES, ...many } }, null, 2)]) {
    const [record, sealed] = await forge(payload);
    assert.deepEqual(check(record, sealed), []);
    assert.equal((await open(record, sealed, signature)).outcome, 'unopenable', payload.slice(0, 40));
  }
  const record = new TextEncoder().encode(new TextDecoder().decode(deposit.record).replace(/"sealed": \{[^}]*\}/, `"sealed": ${deep}`));
  assert.notDeepEqual(check(record, deposit.sealed), []);
});

test('oversized uploads are refused quickly', () => {
  assert.match(check(deposit.record, new Uint8Array(9 * 2 ** 20)).join(), /too large/);
  assert.match(check(new Uint8Array(2 ** 21), deposit.sealed).join(), /too large/);
});

test('a check that broke down is not a rejection', () => {
  const report = (overrides = {}, kernels = {}) => ({ sandboxed: true, judgement: 'rejected', report: {
    ...Object.fromEntries(['resolve_dependencies', 'build_challenge', 'export_challenge'].map((k) => [k, { judgement: 'success' }])),
    kernel_reports: kernels, ...overrides } });
  const verdict = (r) => verdictOf(JSON.stringify(r));
  assert.equal(verdict(report()), 'rejected');
  assert.equal(verdict({ ...report(), judgement: 'accepted' }), 'verified');
  assert.equal(verdict({ ...report(), judgement: 'accepted', sandboxed: false }), 'undecided');
  assert.equal(verdict(report({ build_challenge: { judgement: 'failure' } })), 'undecided');
  assert.equal(verdict(report({}, { a: { judgement: 'success' }, b: { judgement: 'failure' } })), 'undecided');
  for (const broken of ['', 'null', '{}', undefined]) assert.equal(verdictOf(broken), 'undecided');
});
