/-!
# The time lock

The algebra of `src/tlock.js`. Groups, pairing and hash functions are abstract, so the theorems
hold for any choice, including BLS12-381 and SHA-256. What is proved here is that the scheme
opens correctly. That it cannot be opened early is a hardness assumption, which no proof of this
kind can remove.
-/
namespace TauSeal

abbrev Key := BitVec 128

/-- Two groups with scalar multiplication and a pairing that lets scalars change sides. -/
structure Pairing where
  (G₁ G₂ Gₜ : Type)
  mul₁ : Nat → G₁ → G₁
  mul₂ : Nat → G₂ → G₂
  e : G₁ → G₂ → Gₜ
  bilinear : ∀ r s h g, e (mul₁ r h) (mul₂ s g) = e (mul₁ s h) (mul₂ r g)

/-- The hash functions tagged IBE-H2, IBE-H3 and IBE-H4 in the code. -/
structure Hashes (P : Pairing) where
  mask : P.Gₜ → Key
  scalar : Key → Key → Nat
  maskKey : Key → Key

structure Lock (P : Pairing) where
  U : P.G₂
  V : Key
  W : Key

variable (P : Pairing) (H : Hashes P) (g : P.G₂)

/-- `wrapKey`: lock `key` to the round whose curve point is `h`, under the public key `pub`. -/
def wrap (pub : P.G₂) (h : P.G₁) (sigma key : Key) : Lock P :=
  let r := H.scalar sigma key
  { U := P.mul₂ r g
    V := sigma ^^^ H.mask (P.e (P.mul₁ r h) pub)
    W := key ^^^ H.maskKey sigma }

open Classical in
/-- `unwrapKey`: open a lock with a signature, or fail. -/
noncomputable def unwrap (signature : P.G₁) (c : Lock P) : Option Key :=
  let sigma := c.V ^^^ H.mask (P.e signature c.U)
  let key := c.W ^^^ H.maskKey sigma
  if P.mul₂ (H.scalar sigma key) g = c.U then some key else none

theorem xor_cancel (a b : Key) : (a ^^^ b) ^^^ b = a := by
  rw [BitVec.xor_assoc, BitVec.xor_self, BitVec.xor_zero]

/-- The network's signature on a round opens every lock made for that round. Here `s` is the
network's secret: its public key is `s • g` and its signature is `s • h`. -/
theorem unwrap_wrap (s : Nat) (h : P.G₁) (sigma key : Key) :
    unwrap P H g (P.mul₁ s h) (wrap P H g (P.mul₂ s g) h sigma key) = some key := by
  simp [unwrap, wrap, P.bilinear _ s h g, xor_cancel]

/-- Conversely, whatever opens is a lock that `wrap` could have made for that very key: a lock
has one meaning, and a depositor cannot craft one that is open to dispute. -/
theorem wrap_of_unwrap (s : Nat) (h : P.G₁) (c : Lock P) (key : Key)
    (opened : unwrap P H g (P.mul₁ s h) c = some key) :
    ∃ sigma, c = wrap P H g (P.mul₂ s g) h sigma key := by
  simp only [unwrap] at opened
  split at opened
  · next hU =>
    injection opened with hk
    refine ⟨c.V ^^^ H.mask (P.e (P.mul₁ s h) c.U), ?_⟩
    rw [hk] at hU
    cases c with
    | mk U V W =>
      simp only [wrap, Lock.mk.injEq] at *
      refine ⟨hU.symm, ?_, ?_⟩
      · rw [P.bilinear _ s h g, hU, xor_cancel]
      · rw [← hk, xor_cancel]
  · cases opened

/-- The assumptions are satisfiable: integers under multiplication form such a pairing (an
insecure one, which is all that is needed to show the theorems are not vacuous). -/
example : Pairing where
  G₁ := Int
  G₂ := Int
  Gₜ := Int
  mul₁ n x := n * x
  mul₂ n x := n * x
  e := (· * ·)
  bilinear r s h g := by simp only [Int.mul_assoc, Int.mul_left_comm]

end TauSeal
