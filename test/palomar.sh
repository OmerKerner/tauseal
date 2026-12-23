#!/usr/bin/env bash
# An exported deposit must satisfy the Palomar registry. This runs Palomar's own code on one:
# the checks from its starter repository, and the intake rules of its submission server.
# It does not submit anything. Needs Linux, bubblewrap, elan, Ruby, and Python with PyYAML.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$PWD work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fetch() { git init -q "$work/$1"; git -C "$work/$1" fetch -q --depth 1 "https://github.com/PalomarRegistry/$1" "$2"
  git -C "$work/$1" checkout -q FETCH_HEAD; }
fetch PalomarTemplate   40509cb5b9a2721d6b662ad4f44dcb59e1b7d3b6
fetch PalomarSubmission da3848c7ad9afbcc0b500209447885d2578bd38a

cd "$work"
cp "$repo"/test/fixture/mathlib/* PalomarTemplate/LICENSE .
node "$repo/cli.js" seal --title T --author A --statement Challenge.lean --theorem claim --lean v4.37.1 \
  --unlock "$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:%SZ)" Solution.lean formalization.yaml LICENSE
node "$repo/cli.js" open deposits/*
node "$repo/cli.js" export deposits/* project
cmp Challenge.lean project/Challenge.lean
cmp Solution.lean project/Solution.lean

(cd project && lake update)
python3 - PalomarSubmission project <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from scripts import source_requirements, submission_contract, verify_submission
project = Path(sys.argv[2]).resolve()
_, issues = source_requirements.inspect_lean_sources(project)
assert not issues, issues
submission_contract.load_formalization_metadata(project / 'formalization.yaml')
verify_submission.load_comparator_config(project / 'comparator.json')
verify_submission.supported_toolchain((project / 'lean-toolchain').read_text().strip())
packages = verify_submission.manifest_packages(project)
assert 'leanprover-community/mathlib4' in str(packages), packages
print('intake rules: satisfied,', len(packages), 'pinned packages')
PY
cp -r PalomarTemplate/scripts project/
cd project
ruby scripts/validate-formalization.rb
python3 scripts/check-lean-sources.py
scripts/verify-comparator.sh
