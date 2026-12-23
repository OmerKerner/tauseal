#!/usr/bin/env bash
# The judge must accept an honest proof and reject each cheat. Needs Linux, bubblewrap and elan.
# Usage: test/verify.sh honest | mathlib | sorry | axiom | easier | redefine | archived
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$1" = archived ]; then # sealed before statements had to be modules: must stay valid
  exec node cli.js verify deposits/1abfe9e31b35911312cb633a15fe92ab
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
challenge=test/fixture/Challenge.lean
case "$1" in
  honest)  solution=test/fixture/Solution.lean want=0 ;;
  mathlib) solution=test/fixture/mathlib/Solution.lean challenge=test/fixture/mathlib/Challenge.lean want=0 ;;
  *)       solution=test/fixture/cheats/$1.lean want=1 ;;
esac
cp "$solution" "$work/Solution.lean"
# A deposit that opened a minute ago, taken through the real commands.
cp "$challenge" "$work/Challenge.lean"
repo=$PWD; cd "$work"
node "$repo/cli.js" seal --title T --author A --statement Challenge.lean --theorem claim --lean v4.37.1 \
  --unlock "$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:%SZ)" Solution.lean
node "$repo/cli.js" open deposits/*
got=0; node "$repo/cli.js" verify deposits/* || got=$?
echo "$1: exit code $got, expected $want"
[ "$got" = "$want" ]
