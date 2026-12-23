#!/usr/bin/env bash
# The judge must accept an honest proof and reject each cheat. Needs Linux, bubblewrap and elan.
# Usage: test/verify.sh honest | mathlib | sorry | axiom | easier | redefine
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/opened"
challenge=test/fixture/Challenge.lean
case "$1" in
  honest)  solution=test/fixture/Solution.lean want=0 ;;
  mathlib) solution=test/fixture/mathlib/Solution.lean challenge=test/fixture/mathlib/Challenge.lean want=0 ;;
  *)       solution=test/fixture/cheats/$1.lean want=1 ;;
esac
cp "$solution" "$work/opened/Solution.lean"
jq -n --rawfile s "$challenge" '{statement: $s, theorems: ["claim"], lean: "v4.37.1"}' > "$work/record.json"
got=0; node cli.js verify "$work" || got=$?
echo "$1: exit code $got, expected $want"
[ "$got" = "$want" ]
