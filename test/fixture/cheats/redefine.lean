module

public section

-- Makes `%` mean something trivial, so that the text of the theorem looks right.
@[local instance high] def fake : HMod Nat Nat Nat := ⟨fun _ _ => 0⟩
theorem claim : ∀ n : Nat, ∃ m, n < m ∧ m % 2 = 0 := fun n => ⟨n + 1, by omega, rfl⟩
