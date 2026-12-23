# What you must trust

TauSeal removes trust in its host and in authors. It does not remove all trust. This page lists what
is left, so that you can decide whether it is enough for you.

## To keep a proof secret until τ

| You trust that | If this fails |
|---|---|
| Fewer than a threshold of drand's operators collude or are breached. In 2023 this was [12 of 22 nodes](https://docs.drand.love/blog/2023/10/16/quicknet-is-live/); check for current figures. | They could open every deposit early, **and nobody might notice**. |
| BLS12-381, SHA-256 and ChaCha20-Poly1305 hold until τ. They need not hold afterwards. | Anyone able to break them could open deposits early. A large quantum computer would break BLS12-381. |
| Your device, browser and copy of this software are honest at the moment of sealing. | The proof leaks before it is sealed. |

A website can change its code between visits. For a result that matters, use the command line or a
saved copy of `seal.html` whose SHA-256 you have compared, on a machine that is offline.

`seal.html` forbids itself all network requests through its content security policy. That stops
accidents and most attacks, but a malicious version of the page could remove the policy or navigate
away with your data. Being offline is the stronger protection.

## To be sure it opens at τ

| You trust that | If this fails |
|---|---|
| drand is still running at τ. | If drand shuts down, its members [delete their keys](https://docs.drand.love/docs/timelock-encryption/), and later deposits **never open**. This is why waits are limited to one year. If a shutdown is announced, authors should seal and publish again. |
| Someone kept a copy of the two files. | Make copies: Software Heritage, Zenodo, your own site. A copy anywhere is as good as the original. |

Nothing else is needed. In particular, the scheduled workflow is only a convenience.

## To believe a verdict

| You trust that | Notes |
|---|---|
| The Lean statement says what its title says. | **This is the weakest link, and only people can check it.** The statement is public from the first day so that they can. Imports other than Mathlib and the usual ways to customise syntax are refused, but this is a tripwire, not a proof, and an ordinary definition can still mislead. |
| At least one of the checkers run by `lake comparator --paranoid` is sound. | Lean's kernel had [soundness bugs in 2026](https://seclists.org/oss-sec/2026/q4/379). Old verdicts should be checked again after such a fix. |
| The machine that ran the check was not subverted by the proof. | Lean files run code when compiled. They run in a sandbox, on a machine used once, without write access. You can repeat the check yourself. |

The archive says *rejected* only if Lean examined the proof and refused it. If the check broke down,
ran out of time, or the checkers disagreed, it says *undecided*.

Changes to this repository's own code and workflows need a careful human reviewer: whoever can change
them can publish false verdicts here. They still cannot open a deposit early.

## What a deposit does and does not show

- **Before τ, a deposit is only a claim.** `check` confirms that it is well formed and locked to the
  stated time. It may contain nonsense; if so, that becomes public at τ and stays on record.
- **It is dated** by this Git history and by the OpenTimestamps receipt in `record.json.ots`, not by
  anything the author wrote. Until someone runs `ots upgrade` on it, that receipt relies on the
  OpenTimestamps calendars; afterwards on Bitcoin alone. `ots verify` checks it.
- **A copied deposit is exposed at τ**, because the authors are sealed in with the proof. Before τ the
  earlier timestamp is the evidence.
- **Names are not verified.** Someone could deposit under your name.
- **The public files reveal** the statement, the authors, the date and the approximate size.
- **JavaScript is not constant-time.** An attacker already running code on your device while you seal
  might learn something from timing. Such an attacker has easier options.

## Reporting a problem

Please use *Report a vulnerability* under this repository's Security tab.
