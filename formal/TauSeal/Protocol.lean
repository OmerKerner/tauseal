/-!
# The archive

What depositors, thieves and hosts can and cannot do, for the logic of `check` and `open` in
`src/deposit.js`. Hashing and decryption are arbitrary functions; where the real system relies
on SHA-256 having no known collisions, the theorem exhibits the collision that a cheat needs.
-/
namespace TauSeal

variable {Bytes Digest Public Files : Type} [DecidableEq Digest] [DecidableEq Public]

/-- `record.json`: the public claim, and the hash of the sealed file. -/
structure Record (Digest Public : Type) where
  claim : Public
  sealedHash : Digest

inductive Outcome (Files : Type) where
  | invalid
  | unopenable
  | opened (files : Files)

/-- `open`: `decrypt` stands for decryption with the network's signature on the round that the
claim names. There is only one such signature, so this is a function. -/
def openDeposit (hash : Bytes → Digest) (decrypt : Public → Bytes → Option (Public × Files))
    (record : Record Digest Public) (file : Bytes) : Outcome Files :=
  if hash file = record.sealedHash then
    match decrypt record.claim file with
    | some (claim, files) => if claim = record.claim then .opened files else .unopenable
    | none => .unopenable
  else .invalid

variable (hash : Bytes → Digest) (decrypt : Public → Bytes → Option (Public × Files))

/-- **Guaranteed release.** A sealed file opens to its content. The host, the author and the
time of opening do not appear: none of them has a say. -/
theorem release (claim : Public) (files : Files) (file : Bytes)
    (sealed : decrypt claim file = some (claim, files)) :
    openDeposit hash decrypt ⟨claim, hash file⟩ file = .opened files := by
  simp [openDeposit, sealed]

omit [DecidableEq Digest] [DecidableEq Public] in
/-- **No substitution.** Two different files that are both valid for one record are a hash
collision. So nobody can swap the proof after the record is public. -/
theorem no_substitution (record : Record Digest Public) (a b : Bytes)
    (ha : hash a = record.sealedHash) (hb : hash b = record.sealedHash) :
    a = b ∨ (a ≠ b ∧ hash a = hash b) := by
  by_cases h : a = b
  · exact .inl h
  · exact .inr ⟨h, ha.trans hb.symm⟩

/-- **No theft.** If a sealed file opens under a record, its author sealed it for exactly that
claim: same authors, same statement, same unlock time. -/
theorem no_theft (record : Record Digest Public) (file : Bytes) (files : Files)
    (h : openDeposit hash decrypt record file = .opened files) :
    decrypt record.claim file = some (record.claim, files) := by
  unfold openDeposit at h
  split at h
  · split at h
    · next claim files' hd =>
      split at h
      · next hc => cases h; rw [hd, hc]
      · cases h
    · cases h
  · cases h

end TauSeal
