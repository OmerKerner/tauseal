/-!
# Secrecy

A symbolic ("Dolev–Yao") model: encryption is a black box, and an observer may take apart and
recombine everything ever published. This checks the design, not the ciphers. It assumes that
the network has not signed a future round, which is the trust we place in drand.
-/
namespace TauSeal

inductive Message where
  | text (n : Nat)
  | signature (round : Nat)
  | sealed (round : Nat) (content : Message)
  | pair (a b : Message)

open Message

/-- What anyone can work out from the published messages. -/
inductive Knows (published : Message → Prop) : Message → Prop where
  | read {m} : published m → Knows published m
  | left {a b} : Knows published (pair a b) → Knows published a
  | right {a b} : Knows published (pair a b) → Knows published b
  | join {a b} : Knows published a → Knows published b → Knows published (pair a b)
  | lock {r m} : Knows published m → Knows published (sealed r m)
  | unlock {r m} : Knows published (sealed r m) → Knows published (signature r) → Knows published m

/-- At round `now`, a message keeps secret `n` if `n` occurs only under seals for later rounds,
and it contains no signature from the future. -/
def Keeps (n now : Nat) : Message → Prop
  | text k => k ≠ n
  | signature r => r ≤ now
  | sealed r m => now < r ∨ Keeps n now m
  | pair a b => Keeps n now a ∧ Keeps n now b

theorem keeps_of_knows {published : Message → Prop} {n now : Nat}
    (h : ∀ m, published m → Keeps n now m) {m : Message} (k : Knows published m) :
    Keeps n now m := by
  induction k with
  | read hm => exact h _ hm
  | left _ ih => exact ih.1
  | right _ ih => exact ih.2
  | join _ _ iha ihb => exact ⟨iha, ihb⟩
  | lock _ ih => exact .inr ih
  | unlock _ _ ihm ihs => exact ihm.resolve_left (Nat.not_lt.mpr ihs)

/-- **Sealed until τ.** While every published copy of a secret is sealed to a later round, nobody
can work it out: not the host, not other depositors, not all of them together. -/
theorem secret {published : Message → Prop} {n now : Nat}
    (h : ∀ m, published m → Keeps n now m) : ¬ Knows published (text n) :=
  fun k => keeps_of_knows h k rfl

/-- **Open at τ.** Once the round is signed, anyone with the public file can read it. -/
theorem revealed {published : Message → Prop} {r : Nat} {m : Message}
    (file : published (sealed r m)) (beacon : published (signature r)) : Knows published m :=
  .unlock (.read file) (.read beacon)

end TauSeal
