// Run with `npm test`. Everything here is offline: the beacon used is a real, past one.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { check, open, paddedLength, roundOf, seal } from '../src/deposit.js';
import { isBeacon, roundAt, timeOf } from '../src/drand.js';

const BEACON = JSON.parse(await readFile(new URL('beacon.json', import.meta.url)));
const signature = bls.G1.Point.fromBytes(hexToBytes(BEACON.signature));
const iso = (t) => new Date(t * 1000).toISOString().replace('.000', '');
const FIELDS = {
  title: 'One and one', authors: ['A. Turing'], theorems: ['one_add_one'], lean: 'v4.37.1',
  statement: 'theorem one_add_one : 1 + 1 = 2 := sorry\n', unlock: iso(timeOf(BEACON.round)),
};
const FILES = { 'Solution.lean': 'theorem one_add_one : 1 + 1 = 2 := rfl\n', 'notes.md': '∀ ε > 0\n' };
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
    'local notation "ℝ" => Nat', '#eval 1', 'axiom cheat : False', 'elab_rules : term', 'theorem x : \u202e1 = 1 := sorry', '',
  ]) await assert.rejects(seal({ ...FIELDS, statement }, FILES), undefined, statement);
  await seal({ ...FIELDS, statement: 'import Mathlib\nimport Mathlib.Data.Nat.Prime.Basic\n' + FIELDS.statement }, FILES);
});

test('file names that could overwrite trusted files are refused', async () => {
  for (const name of ['../x.md', 'Challenge.lean', 'lakefile.lean', 'lakefile.toml', 'lean-toolchain', '/etc/x.txt',
    'Solution/../Challenge.lean', 'a\\b.md', 'comparator.json', '.hidden.md', 'Solution.lean/x.md']) {
    await assert.rejects(seal(FIELDS, { ...FILES, [name]: '' }), /file not allowed/, name);
  }
  await seal(FIELDS, { ...FILES, 'Solution/Lemma1.lean': '', 'paper.tex': '' });
  await assert.rejects(seal(FIELDS, { 'notes.md': '' }), /Solution.lean is missing/);
});

test('arithmetic agrees with the Lean definitions proved correct in formal/', async () => {
  const vectors = JSON.parse(await readFile(new URL('vectors.json', import.meta.url)));
  assert.ok(vectors.roundAt.length > 20 && vectors.paddedLength.length > 20);
  for (const [t, round] of vectors.roundAt) assert.equal(roundAt(t), round);
  for (const [n, size] of vectors.paddedLength) assert.equal(paddedLength(n), size);
});
