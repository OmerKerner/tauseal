// Our lock against drand's own JavaScript implementation, in both directions.
// CI repeats this with drand's official Go tool, `tle`.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { hexToBytes } from '@noble/hashes/utils.js';
import { Decrypter, Encrypter, armor } from 'age-encryption';
import { unwrapKey, wrapKey } from '../src/tlock.js';

const tlock = createRequire(import.meta.url)('tlock-js');
const BEACON = JSON.parse(await readFile(new URL('beacon.json', import.meta.url)));
const client = { // a drand client that only knows one past beacon
  chain: () => ({ info: async () => tlock.defaultChainInfo }),
  get: async () => ({ ...BEACON }),
  options: { disableBeaconVerification: true },
};
const message = 'x'.repeat(70_000) + 'ζ(s) = 0'; // longer than one 64 KiB chunk

test('drand can open what we seal', async (t) => {
  t.mock.method(console, 'log', () => {}); // tlock-js prints beacons
  const encrypter = new Encrypter();
  encrypter.addRecipient({ wrapFileKey: (key) => [wrapKey(BEACON.round, key)] });
  const sealed = armor.encode(await encrypter.encrypt(message));
  assert.equal((await tlock.timelockDecrypt(sealed, client)).toString('utf8'), message);
});

test('we can open what drand seals', async () => {
  const sealed = armor.decode(await tlock.timelockEncrypt(BEACON.round, tlock.Buffer.from(message), client));
  const decrypter = new Decrypter();
  const signature = bls.G1.Point.fromBytes(hexToBytes(BEACON.signature));
  decrypter.addIdentity({ unwrapFileKey: ([stanza]) => unwrapKey(stanza, signature) });
  assert.equal(await decrypter.decrypt(sealed, 'text'), message);
});
