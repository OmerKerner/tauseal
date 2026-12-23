// The clock. drand's "quicknet" is a public beacon run by independent organisations.
// Every 3 seconds a threshold of them jointly signs the next round number.
// That signature is the key that opens everything sealed to that round.
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';

// Constants of the network, pinned here so that sealing needs no network access.
// Compare with https://api.drand.sh/<CHAIN>/info
export const CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
export const PUBLIC_KEY = bls.G2.Point.fromHex(
  '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c' +
  '8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb' +
  '5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a');
export const GENESIS = 1692803367; // Unix time of round 1, in seconds
export const PERIOD = 3; // seconds between rounds

export const RELAYS = [
  'https://api.drand.sh', 'https://api2.drand.sh', 'https://api3.drand.sh', 'https://drand.cloudflare.com',
];

// The first round published at or after Unix time `t`. Proved in formal/TauSeal/Arithmetic.lean.
export const roundAt = (t) => Math.floor((t - GENESIS + PERIOD - 1) / PERIOD) + 1;
export const timeOf = (round) => GENESIS + (round - 1) * PERIOD;

// The curve point that the network signs for `round`.
export function roundPoint(round) {
  const id = new Uint8Array(8);
  new DataView(id.buffer).setBigUint64(0, BigInt(round));
  return bls.G1.hashToCurve(sha256(id), { DST: 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_' });
}

export const parseSignature = (hex) => bls.G1.Point.fromHex(hex);

// Is `signature` (a G1 point) the network's signature on `round`?
export function isBeacon(round, signature) {
  const { Fp12 } = bls.fields;
  return Fp12.eql(bls.pairing(signature, bls.G2.Point.BASE), bls.pairing(roundPoint(round), PUBLIC_KEY));
}

// Fetch the signature for `round`. Relays are not trusted: the first *valid* answer wins.
export async function fetchBeacon(round) {
  if (timeOf(round) * 1000 > Date.now()) {
    throw new Error(`still sealed until ${new Date(timeOf(round) * 1000).toISOString()}`);
  }
  const race = new AbortController();
  const timer = setTimeout(() => race.abort(), 20_000);
  const ask = async (relay) => {
    const reply = await fetch(`${relay}/${CHAIN}/public/${round}`, { signal: race.signal });
    const signature = parseSignature((await reply.json()).signature);
    if (!isBeacon(round, signature)) throw new Error('invalid signature');
    return signature;
  };
  try { return await Promise.any(RELAYS.map(ask)); } catch {
    throw new Error('no drand relay returned a valid signature; try again later');
  } finally {
    clearTimeout(timer);
    race.abort(); // stop waiting for the slower relays
  }
}
