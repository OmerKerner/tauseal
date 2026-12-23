#!/usr/bin/env bash
# drand's official Go tool must open our seals, and we must open its. Needs `tle` and network access.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
node --input-type=module -e '
import { readFile, writeFile } from "node:fs/promises";
import { seal } from "./src/deposit.js";
const { sealed } = await seal({ title: "t", authors: ["a"], theorems: ["claim"], lean: "v4.37.1",
  statement: await readFile("test/fixture/Challenge.lean", "utf8"), unlock: "2026-12-01T00:00:00Z" },
  { "Solution.lean": await readFile("test/fixture/Solution.lean", "utf8") });
await writeFile(process.argv[1], sealed);' "$work/ours.age"
# An old round: some relays, including the default of tle, are unreliable for these.
tle --decrypt --network https://api3.drand.sh -o "$work/ours.json" "$work/ours.age"
diff <(jq -j '.files["Solution.lean"]' "$work/ours.json") test/fixture/Solution.lean
echo "tle opened our seal"

echo "sealed by tle" | tle --encrypt --duration 5s -o "$work/theirs.age"
sleep 10
node --input-type=module -e '
import { readFile } from "node:fs/promises";
import { Decrypter } from "age-encryption";
import { fetchBeacon } from "./src/drand.js";
import { unwrapKey } from "./src/tlock.js";
const d = new Decrypter();
d.addIdentity({ unwrapFileKey: async ([s]) => unwrapKey(s, await fetchBeacon(Number(s.args[1]))) });
process.stdout.write(await d.decrypt(new Uint8Array(await readFile(process.argv[1])), "text"));' "$work/theirs.age" | grep -x "sealed by tle"
echo "we opened a tle seal"
