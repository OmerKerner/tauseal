import TauSeal.Arithmetic
/-! Prints `test/vectors.json`: `lake env lean --run Vectors.lean > ../test/vectors.json` -/
open TauSeal

def table (f : Nat → Nat) (inputs : List Nat) : String :=
  "[" ++ ", ".intercalate (inputs.map fun n => s!"[{n}, {f n}]") ++ "]"

def main : IO Unit := do
  let times := (List.range 12).map (genesis + ·) ++ (List.range 12).map (1798000000 + · * 7919)
    ++ (List.range 6).map (4102444800 + ·)
  let sizes := (List.range 8).flatMap fun k => let n := 65536 * 2 ^ k; [n - 1, n, n + 1]
  IO.println s!"\{\n  \"roundAt\": {table roundAt times},\n  \"paddedLength\": {table paddedLength (0 :: 1 :: sizes)}\n}"
