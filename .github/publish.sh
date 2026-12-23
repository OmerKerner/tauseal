#!/usr/bin/env bash
# Commits the changes under deposits/ to main, on top of whatever has arrived meanwhile.
set -euo pipefail
git config user.name "TauSeal archive"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add deposits
if git diff --cached --quiet; then exit 0; fi
git commit -qm "Archive: $1"
for _ in 1 2 3; do git pull -q --rebase && git push -q && exit 0; sleep 5; done
exit 1
