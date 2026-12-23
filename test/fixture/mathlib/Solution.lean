import Mathlib

theorem claim : Irrational (Real.sqrt 2) := by
  simpa using Nat.prime_two.irrational_sqrt
