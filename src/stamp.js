// The date. Asks OpenTimestamps for a receipt that a record's hash existed now, so that the date
// survives even if this archive's own history is lost or rewritten. Only the hash is sent. The
// calendars anchor it in Bitcoin within hours; `ots upgrade` then makes the receipt self-contained.
// The result is a standard .ots file; check it with `ots verify` (https://opentimestamps.org).
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

const CALENDARS = [
  'https://alice.btc.calendar.opentimestamps.org',
  'https://bob.btc.calendar.opentimestamps.org',
  'https://finney.calendar.eternitywall.com',
];
const MAGIC = concatBytes(utf8ToBytes('\0OpenTimestamps\0\0Proof\0'), hexToBytes('bf89e2e884e89294'));
const VERSION = Uint8Array.of(1);
const SHA256 = Uint8Array.of(0x08);
const FORK = Uint8Array.of(0xff); // "another branch follows this one"

export async function stamp(record) {
  const digest = sha256(record);
  const replies = await Promise.allSettled(CALENDARS.map(async (calendar) => {
    const reply = await fetch(`${calendar}/digest`, { method: 'POST', body: digest, signal: AbortSignal.timeout(15_000) });
    if (!reply.ok) throw new Error(`${calendar}: ${reply.status}`);
    return new Uint8Array(await reply.arrayBuffer());
  }));
  const branches = replies.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!branches.length) throw new Error('no OpenTimestamps calendar answered');
  const tree = branches.flatMap((b, i) => (i < branches.length - 1 ? [FORK, b] : [b]));
  return concatBytes(MAGIC, VERSION, SHA256, digest, ...tree);
}
