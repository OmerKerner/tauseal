// The judge. Builds a small trusted Lean project around a deposit and asks Lean's own
// `lake comparator` whether Solution.lean proves exactly what the public statement says, with
// only the three standard axioms, according to Lean's kernel and the independent checkers
// bundled with it (--paranoid).
//
// Lean files can run arbitrary code while they compile. The comparator builds them in a
// bubblewrap sandbox; still, run this only on a disposable machine that holds no secrets.
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { open, readRecord, roundOf } from './deposit.js';
import { isBeacon, parseSignature } from './drand.js';

const AXIOMS = ['propext', 'Quot.sound', 'Classical.choice'];
const TIME_LIMIT = 2 * 3600 * 1000;

// Decrypts again rather than trusting files already on disk: what is judged is what was sealed.
export async function verify(record, sealed, signatureHex) {
  const { publicPart } = readRecord(record);
  const signature = parseSignature(signatureHex);
  if (!isBeacon(roundOf(publicPart), signature)) throw new Error('not the signature for this deposit');
  const { reason, files } = await open(record, sealed, signature);
  if (reason) throw new Error(`unopenable: ${reason}`);

  const { statement, theorems, lean } = publicPart;
  const usesMathlib = /\bimport\s+Mathlib/.test(statement);
  const project = await mkdtemp(join(tmpdir(), 'tauseal-'));
  const put = async (name, content) => {
    await mkdir(dirname(join(project, name)), { recursive: true });
    await writeFile(join(project, name), content);
  };
  const lake = (args, stdout) => spawnSync('lake', args,
    { cwd: project, stdio: ['ignore', stdout, 'inherit'], timeout: TIME_LIMIT, maxBuffer: 2 ** 28, encoding: 'utf8' });

  try {
    await put('lean-toolchain', `leanprover/lean4:${lean}\n`);
    await put('lakefile.toml', [
      'name = "deposit"',
      ...(usesMathlib ? ['[[require]]', 'name = "mathlib"', 'scope = "leanprover-community"', `rev = "${lean}"`] : []),
      '[[lean_lib]]', 'name = "Challenge"', '[[lean_lib]]', 'name = "Solution"', '',
    ].join('\n'));
    await put('comparator.json', JSON.stringify({
      challenge_module: 'Challenge', solution_module: 'Solution', theorem_names: theorems, permitted_axioms: AXIOMS,
    }));
    // Fetch trusted dependencies before any untrusted file is present.
    if (lake(['update'], 'inherit').status !== 0) return 'undecided';

    await put('Challenge.lean', statement);
    for (const [name, content] of Object.entries(files)) {
      if (name.endsWith('.lean')) await put(name, content);
    }
    const { stdout } = lake(['comparator', '--paranoid', '--json'], 'pipe');
    console.log(stdout);
    return verdictOf(stdout);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

// "Rejected" must mean that Lean looked at the proof and refused it. If the check itself broke
// down, or the checkers disagree, that says nothing about the proof.
export function verdictOf(json) {
  let result;
  try { result = JSON.parse(json); } catch { return 'undecided'; }
  const { report = {}, sandboxed, judgement } = result ?? {};
  if (sandboxed !== true) return 'undecided';
  if (judgement === 'accepted') return 'verified';
  const ran = ['resolve_dependencies', 'build_challenge', 'export_challenge'].every((s) => report[s]?.judgement === 'success');
  const accepts = Object.values(report.kernel_reports ?? {}).some((k) => k.judgement === 'success');
  return ran && !accepts ? 'rejected' : 'undecided';
}
