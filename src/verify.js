// The judge. Builds a small trusted Lean project around an opened deposit and asks Lean's own
// `lake comparator` whether Solution.lean proves exactly what the public statement says, with
// only the three standard axioms, according to Lean's kernel and the independent checkers
// bundled with it (--paranoid).
//
// Lean files can run arbitrary code while they compile. The comparator builds them in a
// bubblewrap sandbox; still, run this only on a disposable machine that holds no secrets.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const AXIOMS = ['propext', 'Quot.sound', 'Classical.choice'];

export async function verify(deposit) {
  const { statement, theorems, lean } = JSON.parse(await readFile(join(deposit, 'record.json'), 'utf8'));
  const usesMathlib = /\bimport\s+Mathlib/.test(statement);
  const project = await mkdtemp(join(tmpdir(), 'tauseal-'));
  const put = (name, content) => writeFile(join(project, name), content);
  const lake = (...args) => spawnSync('lake', args, { cwd: project, stdio: 'inherit' });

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
    if (lake('update').status !== 0) throw new Error('could not prepare the Lean project');

    for (const name of ['Solution.lean', 'Solution']) { // nothing else from the deposit is needed
      const from = join(deposit, 'opened', name);
      if (existsSync(from)) await cp(from, join(project, name), { recursive: true });
    }
    await put('Challenge.lean', statement);
    const { status } = lake('comparator', '--paranoid');
    if (status !== 0 && status !== 1) throw new Error('the comparator could not run (it needs Linux and bubblewrap)');
    return status === 0;
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}
