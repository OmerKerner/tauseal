/-!
# Arithmetic

The two calculations the sealer relies on, defined exactly as in `src/drand.js` and
`src/deposit.js`. `Vectors.lean` evaluates these definitions, and `npm test` checks that the
JavaScript gives the same numbers.
-/
namespace TauSeal

def genesis := 1692803367
def period := 3

/-- The first round published at or after time `t`. -/
def roundAt (t : Nat) : Nat := (t - genesis + period - 1) / period + 1

/-- When a round is published. -/
def timeOf (round : Nat) : Nat := genesis + (round - 1) * period

/-- A deposit never opens before its unlock time. -/
theorem never_early (t : Nat) : t ≤ timeOf (roundAt t) := by
  unfold timeOf roundAt genesis period; omega

/-- It opens less than one period (3 seconds) after its unlock time. -/
theorem never_late (t : Nat) (h : genesis ≤ t) : timeOf (roundAt t) < t + period := by
  unfold timeOf roundAt genesis period at *; omega

/-- No earlier round would do. -/
theorem roundAt_least (t r : Nat) (h : t ≤ timeOf r) (hr : 1 ≤ r) : roundAt t ≤ r := by
  unfold timeOf roundAt genesis period at *; omega

/-- Double `size` until `length` fits. -/
def grow (length size : Nat) : Nat :=
  if h : size < length ∧ 0 < size then grow length (size * 2) else size
termination_by length - size
decreasing_by omega

/-- The published size of a proof of the given length. -/
def paddedLength (length : Nat) : Nat := grow length 65536

theorem le_grow (length size : Nat) (h : 0 < size) : length ≤ grow length size := by
  fun_induction grow length size with
  | case1 size _ ih => exact ih (by omega)
  | case2 size _ => omega

/-- The proof always fits. -/
theorem fits (length : Nat) : length ≤ paddedLength length := le_grow _ _ (by decide)

theorem grow_pow (length size : Nat) : ∃ k, grow length size = size * 2 ^ k := by
  fun_induction grow length size with
  | case1 size _ ih =>
    obtain ⟨k, hk⟩ := ih
    exact ⟨k + 1, by rw [hk, Nat.pow_succ, Nat.mul_assoc, Nat.mul_comm 2]⟩
  | case2 size _ => exact ⟨0, by simp⟩

/-- The size reveals only a power of two, nothing finer about the length. -/
theorem size_is_coarse (length : Nat) : ∃ k, paddedLength length = 65536 * 2 ^ k :=
  grow_pow _ _

end TauSeal
