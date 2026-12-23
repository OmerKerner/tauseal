// The lock. Encrypts a 16-byte file key to a future drand round, so that only the
// network's signature on that round recovers it. This is the "tlock" scheme of
// Gailly, Melissaris and Romailler (https://eprint.iacr.org/2023/189), byte-compatible
// with drand's own tools: `tle --decrypt` opens our files without any of our code.
//
// Why it works: with secret s, public key P = s·G2, round point H and signature S = s·H,
//     e(r·H, P) = e(S, r·G2).
// The sealer computes the left side (knowing r); the opener computes the right (knowing S).
// Correctness is proved in formal/TauSeal/Tlock.lean.
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToNumberBE, concatBytes, numberToBytesBE } from '@noble/curves/utils.js';
import { randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { Stanza } from 'age-encryption';
import { CHAIN, PUBLIC_KEY, roundPoint } from './drand.js';

const KEY = 16; // bytes in an age file key
const POINT = 96; // bytes in a compressed G2 point
const G = bls.G2.Point.BASE;

const hash = (tag, ...parts) => sha256(concatBytes(utf8ToBytes(tag), ...parts));
const xor = (a, b) => a.map((byte, i) => byte ^ b[i]);

// Pairing output to bytes, highest coefficient first, as drand's Go library does it.
const gtBytes = (x) => typeof x === 'bigint'
  ? numberToBytesBE(x, 48)
  : concatBytes(...[x.c2, x.c1, x.c0].filter((c) => c !== undefined).map(gtBytes));

const mask = (gt) => hash('IBE-H2', gtBytes(gt)).slice(0, KEY);
const maskKey = (sigma) => hash('IBE-H4', sigma).slice(0, KEY);

// The scalar r is derived from sigma and the key, which lets the opener recompute and check it.
function scalar(sigma, key) {
  const seed = hash('IBE-H3', sigma, key);
  for (let i = 1; i < 65535; i++) {
    const h = sha256(concatBytes(Uint8Array.of(i & 255, i >> 8), seed));
    h[0] >>= 1;
    const r = bytesToNumberBE(h);
    if (r > 0n && r < bls.fields.Fr.ORDER) return r;
  }
  throw new Error('unreachable: no scalar found');
}

export function wrapKey(round, key, sigma = randomBytes(KEY)) {
  const r = scalar(sigma, key);
  const U = G.multiply(r);
  const V = xor(sigma, mask(bls.pairing(roundPoint(round).multiply(r), PUBLIC_KEY)));
  const W = xor(key, maskKey(sigma));
  return new Stanza(['tlock', String(round), CHAIN], concatBytes(U.toBytes(), V, W));
}

export function unwrapKey(stanza, signature) {
  if (stanza.body.length !== POINT + 2 * KEY) throw new Error('malformed time lock');
  const U = bls.G2.Point.fromBytes(stanza.body.slice(0, POINT));
  U.assertValidity();
  const V = stanza.body.slice(POINT, POINT + KEY);
  const W = stanza.body.slice(POINT + KEY);
  const sigma = xor(V, mask(bls.pairing(signature, U)));
  const key = xor(W, maskKey(sigma));
  if (!G.multiply(scalar(sigma, key)).equals(U)) throw new Error('time lock does not open');
  return key;
}
