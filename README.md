# TauSeal

**Proofs sealed until time τ.**

Finding a proof and understanding it used to happen more or less together. With AI, they are coming
apart: a proof can be found, and checked by Lean, before any human understands it.

TauSeal is for the time in between. You claim the result today by publishing its exact statement in
Lean, with the *proof* sealed. The proof opens by itself on a date you choose, at most 90 days away.
Until then, you can work to understand it, have it reviewed, and write a paper people can read.

- **Nobody can read the proof before that date**, including whoever runs the archive.
- **Nobody can stop it from opening on that date**, including you.
- **When it opens, Lean judges it**, in public.

The first two rest on one assumption: that the independent operators of a public clock, drand, do not
conspire, and keep it running.

It works like a provisional patent application, or like the sealed envelopes (*plis cachetés*) of
the French Académie des sciences. In February 1940 Wolfgang Doeblin sent it one on Kolmogorov's
equation. He died that June. It was opened in 2000, and showed that he had been
[decades ahead](https://en.wikipedia.org/wiki/Wolfgang_Doeblin) in the theory of diffusions.

> **Status: prototype.** It works end to end, but it was written by an AI model (Claude) and has so
> far been reviewed only by another instance of it. No human expert has audited it. Do not rely on it
> yet for a result that matters to you. Read [what you must trust](SECURITY.md).

New here? [The one-page explanation](EXPLAINER.md) needs no knowledge of cryptography, and there is a
[demonstration site](https://omerkerner.github.io/tauseal/). It is not a service: please do not deposit real
results there.

## How it works

[drand](https://docs.drand.love) is a public clock run jointly by independent organisations. Every
three seconds, a threshold of them signs the number of the current round. Nobody can produce the
signature for a future round alone, and once it exists, everyone has it. TauSeal uses that future
signature as the key ([tlock](https://eprint.iacr.org/2023/189)).

```
 today    author ──seal──▶ record.json   the claim, stated in Lean      ┐ public at once,
          (offline)        sealed.age    the proof, encrypted to time τ ┘ copied anywhere

 time τ   drand signs round τ ──▶ anyone decrypts ──▶ Lean compares proof with claim ──▶ verdict
```

There is no server, account, database, key to guard or release button. An archive is a folder of
files in Git. If every copy of this software vanished, drand's own
[`tle`](https://github.com/drand/tlock) would still open every deposit:
`tle --decrypt --network https://api3.drand.sh sealed.age`.

## Use it

**In a browser:** open `seal.html`, from an archive's website or from `npm ci && npm run build`,
which puts it in `dist/`. It is one self-contained file that works offline, and its security policy
denies it the network.

**On the command line** (Node 22 or later):

```sh
npm ci
node cli.js seal --title "Every even number is ..." --author "A. Author" \
  --statement Challenge.lean --theorem my_theorem --lean v4.37.1 \
  --unlock 2027-03-01T00:00:00Z Solution.lean formalization.yaml LICENSE notes.md
```

`Challenge.lean` is the public statement, with `sorry` for the proof. Everything on the last line is
secret until the date. Both Lean files must be modules, like this:

```lean
module
public import Mathlib
public section

/-- What the theorem says, in words. -/
theorem my_theorem : 1 + 1 = 2 := sorry
```

This writes `deposits/<id>/`. Publish the folder with a pull request here, and anywhere else you like.

After the date, anyone can run:

```sh
node cli.js open   deposits/<id>   # decrypt
node cli.js verify deposits/<id>   # let Lean judge (Linux; use a disposable machine)
node cli.js export deposits/<id> my-project   # prepare it for the Palomar registry
```

`verify` runs Lean's own `lake comparator --paranoid`: the statement must match exactly, only the
three standard axioms are allowed, and Lean's kernel and every bundled independent checker must
agree.

### Then register it with Palomar

[Palomar](https://palomar-registry.org/) is a public registry of Lean-checked results. `export`
writes the layout it [asks for](https://palomar-registry.org/how-to-submit). You then run `lake update`,
push the folder to a public GitHub repository, and submit it there yourself. For this to work:

- Seal a [`formalization.yaml`](https://github.com/mathlib-initiative/formalization.yaml) (authorship,
  sources, use of AI) and a `LICENSE` with the proof, or add them after opening.
- Imports are limited to Mathlib and your own `Solution/` files. If the proof uses Mathlib, the statement
  must import it too.
- Palomar also judges whether a result is of research interest, which no tool can promise.

TauSeal's tests run Palomar's own [checks](test/palomar.sh) on an exported deposit.

## Host it

**As a website.** Fork this repository, change `repository` in `package.json`, remove the two
demonstration notices in `web/`, set the repository
variable `PAGES` to `on`, and select *GitHub Actions* under Settings → Pages. The scheduled
[workflow](.github/workflows/archive.yml) timestamps, opens and judges deposits. Elsewhere,
`npm run build` makes a static site in `dist/` that any web server can host.

**Inside an existing archive.** Add one script and one element to your submission page:

```html
<script type="module" src="tauseal-form.js"></script>
<tauseal-form></tauseal-form>
<script>
  document.querySelector('tauseal-form').addEventListener('sealed', ({ detail }) => {
    // detail.id, detail.record (Uint8Array), detail.sealed (Uint8Array)
    // Store both files unchanged beside the submission. That is the whole integration.
  });
</script>
```

On your server, `check(record, sealed)` from [`src/deposit.js`](src/deposit.js) validates an upload.
Scripts on the embedding page can see the proof before it is sealed, so authors must trust that
page. Offer `seal.html` as the alternative for those who would rather not.

## Read it

To check that sealing is honest, read the first three files and the one you seal with, `cli.js` or
`web/form.js`: about 400 lines in all.

| File | What it does |
|---|---|
| [`src/drand.js`](src/drand.js) | the clock: rounds, and checking the network's signature |
| [`src/tlock.js`](src/tlock.js) | the lock: encrypting a key to a future round |
| [`src/deposit.js`](src/deposit.js) | the deposit: seal, check, open |
| [`src/verify.js`](src/verify.js) | the judge: running Lean safely |
| [`src/stamp.js`](src/stamp.js) | the date: an OpenTimestamps receipt for a record |
| [`cli.js`](cli.js), [`web/`](web), [`build.js`](build.js) | command line, pages, and how pages are built |

There are three runtime dependencies, pinned exactly: `@noble/curves`, `@noble/hashes` and
`age-encryption`. Pages are not minified, and `npm run build` prints their SHA-256, so you can
check that a site serves what this source produces.

## What is proved

[`formal/`](formal/TauSeal) proves these in Lean, with no Mathlib and only the standard axioms:

| Theorem | Meaning |
|---|---|
| `never_early`, `never_late` | the chosen round is at or after the unlock time, by less than 3 seconds |
| `unwrap_wrap` | the network's signature opens every lock made for its round |
| `wrap_of_unwrap` | a lock has one meaning: one that opens is one that was honestly made for that key |
| `release` | an honestly sealed file opens to its content, whoever opens it, whatever the host or author want |
| `no_substitution` | replacing the sealed file after publication requires a hash collision |
| `no_theft` | a file opens only under the authors, statement and date it was sealed with |
| `size_is_coarse` | the file size reveals only a power of two |
| `secret`, `revealed` | in a symbolic model: unreadable to everyone before τ, readable by anyone after |

**These are theorems about a model, not about the JavaScript.** The code is written to mirror the
model. Tests tie the two together where they can: the arithmetic is compared with numbers computed
by the Lean definitions, and the lock is tested in both directions against two independent
implementations by drand (JavaScript and Go). That drand's cryptography cannot be broken is an
assumption; no proof here removes it.

Why not prove the code itself in [Rattle](https://github.com/anthropics/rattle)? Rattle compiles to
x86 Linux programs, not browsers, and its authors say not to use it for deployment yet. A verified
command-line sealer would be a good future use of it.

## Not here yet

- **Proof of correctness before opening.** Until τ a deposit is an unverified claim. Projects such
  as [Margin](https://github.com/matteobusi/margin) aim to show in zero knowledge that Lean accepts
  a hidden proof. When that is mature, it can be added as a third file. A simpler route may be a signed
  certificate from a registry that checked the proof in confidence, if one offers that.
- **A rule on credit.** We suggest that a priority claim should lapse unless a readable paper
  appears by τ. That is for the community to decide, not for code.
- **Finished Bitcoin timestamps.** `record.json.ots` starts as a receipt from the OpenTimestamps
  calendars. Someone must run `ots upgrade` on it, some hours later, for it to stand on Bitcoin alone.
- **Verified identity.** An author name is only text, as sure as the pull request that brought it.

## Licence

MIT. TauSeal is not affiliated with arXiv, drand, Lean or the Académie des sciences.
τ is the usual symbol for a stopping time.
