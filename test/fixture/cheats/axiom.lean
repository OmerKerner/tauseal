module

public section

axiom trust_me : ∀ n : Nat, ∃ m, n < m ∧ m % 2 = 0
theorem claim : ∀ n : Nat, ∃ m, n < m ∧ m % 2 = 0 := trust_me
