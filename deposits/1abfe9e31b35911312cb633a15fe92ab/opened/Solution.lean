theorem even_unbounded : ∀ n : Nat, ∃ m, n < m ∧ m % 2 = 0 :=
  fun n => ⟨2 * n + 2, by omega, by omega⟩
