#!/usr/bin/env node
// The command line: a thin layer of files and arguments over src/.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { check, idOf, open, readRecord, roundOf, seal } from './src/deposit.js';
import { fetchBeacon } from './src/drand.js';
import { stamp } from './src/stamp.js';
import { verify } from './src/verify.js';

const USAGE = `tauseal: proofs sealed until time τ

  tauseal seal --title T --author A --statement Challenge.lean --theorem NAME
               --lean v4.37.1 --unlock 2027-03-01T00:00:00Z Solution.lean [notes.md ...]
                         make a deposit (works offline)
  tauseal check  DEPOSIT [--new]  verify what can be verified before the unlock time
  tauseal stamp  DEPOSIT          date the record with OpenTimestamps
  tauseal open   DEPOSIT          after the unlock time: decrypt into DEPOSIT/opened
  tauseal verify DEPOSIT          after opening: have Lean judge the proof (Linux only)

--author and --theorem may be repeated. A DEPOSIT is a folder with record.json and sealed.age.`;

const MAX_WAIT = 366 * 24 * 3600 * 1000; // the longest embargo this archive accepts

const { values: opt, positionals: [command, ...args] } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' }, author: { type: 'string', multiple: true },
    statement: { type: 'string' }, theorem: { type: 'string', multiple: true },
    lean: { type: 'string' }, unlock: { type: 'string' }, new: { type: 'boolean' },
  },
});
const read = async (dir) => [await readFile(join(dir, 'record.json')), await readFile(join(dir, 'sealed.age'))]
  .map((b) => new Uint8Array(b));
const text = async (path) => (await readFile(path, 'utf8')).replaceAll('\r\n', '\n');

const commands = {
  async seal() {
    const files = {};
    for (const path of args) files[basename(path)] = await text(path);
    const { id, record, sealed } = await seal({
      title: opt.title, authors: opt.author, statement: await text(opt.statement ?? 'Challenge.lean'),
      theorems: opt.theorem, lean: opt.lean, unlock: opt.unlock,
    }, files);
    const dir = join('deposits', id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'record.json'), record);
    await writeFile(join(dir, 'sealed.age'), sealed);
    console.log(`Sealed in ${dir}\nOnce published it cannot be withdrawn, and it opens at ${opt.unlock}.\nKeep your own copy of the proof: nobody, including you, can open it earlier.`);
  },
  async check([dir]) {
    const [record, sealed] = await read(dir);
    const problems = check(record, sealed);
    if (idOf(record) !== basename(resolve(dir))) problems.push(`the folder must be named ${idOf(record)}`);
    if (opt.new && !problems.length) {
      // Nothing else may come along: outcome.json, for one, is written by the archive alone.
      const names = (await readdir(dir, { withFileTypes: true })).map((e) => (e.isFile() ? e.name : '?')).sort().join();
      if (names !== 'record.json,sealed.age') problems.push('a new deposit holds only record.json and sealed.age');
      const wait = Date.parse(readRecord(record).publicPart.unlock) - Date.now();
      if (wait <= 0 || wait > MAX_WAIT) problems.push('a new deposit must unlock within the next 366 days');
    }
    if (problems.length) throw new Error(problems.join('\n'));
    console.log('Well formed and locked to its unlock time. Whether it holds a proof is unknown until then.');
  },
  async stamp([dir]) {
    await writeFile(join(dir, 'record.json.ots'), await stamp((await read(dir))[0]), { flag: 'wx' });
    console.log(`Stamped. In a few hours: ots upgrade ${dir}/record.json.ots`);
  },
  async open([dir]) {
    const [record, sealed] = await read(dir);
    const problems = check(record, sealed);
    if (problems.length) throw new Error(problems.join('\n'));
    const round = roundOf(readRecord(record).publicPart);
    const signature = await fetchBeacon(round);
    const { outcome, reason, files } = await open(record, sealed, signature);
    await rm(join(dir, 'opened'), { recursive: true, force: true });
    for (const [name, content] of Object.entries(files)) {
      const path = join(dir, 'opened', name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }
    // The signature is kept so that anyone can repeat this even if drand is gone one day.
    const result = { outcome, reason, round, signature: signature.toHex() };
    await writeFile(join(dir, 'outcome.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(reason ? `${outcome}: ${reason}` : `${outcome}: see ${join(dir, 'opened')}`);
  },
  async verify([dir]) {
    const { signature } = JSON.parse(await readFile(join(dir, 'outcome.json'), 'utf8'));
    const verdict = await verify(...await read(dir), signature);
    console.log({
      verified: 'VERIFIED: Lean accepts this proof of the stated theorem.',
      rejected: 'REJECTED: Lean does not accept this proof.',
      undecided: 'UNDECIDED: the check could not be completed. Nothing is known about the proof.',
    }[verdict]);
    process.exitCode = { verified: 0, rejected: 1, undecided: 3 }[verdict];
  },
};

if (!Object.hasOwn(commands, command ?? '') || (command !== 'seal' && args.length !== 1)) {
  console.log(USAGE);
  process.exitCode = command ? 2 : 0;
} else {
  try { await commands[command](args); } catch (error) { console.error(`tauseal: ${error.message}`); process.exitCode = 2; }
}
