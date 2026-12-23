# Announcing a proof before you publish it

*A one-page explanation of TauSeal for mathematicians.*

**If you can publish your proof, publish it.** This page is about the other case: someone announces a
result and does not show the proof.

## The problem

Today such an announcement is a post on social media. Nobody else can tell whether a proof exists,
whether it proves what the post says, or when it will appear. If it later appears, nobody can tell
whether it is the one the author had on the day of the claim. Meanwhile, others working on the same
problem must decide whether to stop.

## What TauSeal does

The author publishes two files on the day of the announcement:

1. **The claim**, readable by everyone: the exact statement in Lean, the authors, and an opening date
   at most 90 days away.
2. **The proof**, encrypted so that it can be read only from that date.

Then nothing more depends on the author, or on whoever hosts the files. It depends on
[drand](https://docs.drand.love), a public clock run jointly by independent organisations: that not
too many of them conspire, and that the clock keeps running.

- **Nobody can read it early.** The key is produced by the clock on that date. No single
  organisation can produce it sooner.
- **Nobody can stop or change it.** On that date the key becomes public, and anyone with a copy of
  the files can open them.
- **It then gets checked in public.** Lean compares the proof with the original claim. The result
  stays on record: *verified*, *rejected*, or *undecided* if the check could not be completed.

It is a modern *pli cacheté*, the sealed envelope that authors could leave with the French Académie
des sciences, except that this one opens itself.

## What it does not do

- **It does not show that the proof is right before the date.** Until then it is only a claim, and
  should be treated as one. An empty or wrong envelope is exposed when it opens, not before.
- **It does not decide who deserves credit.** It records who claimed what, and when. Names are not
  verified. Terence Tao, for one, [argues](https://teorth.github.io/tao-web/ai-views.html) that credit should go to the
  first clear explanation, and nothing here speaks against that.
- **It does not explain the proof.** A Lean file that compiles is not understanding. Notes or a paper
  can be sealed along with it.
- **It does not check that the Lean statement means what the title says.** Only readers can do that.
  They can start on the first day, because the statement is public.

## Is this an excuse to withhold proofs?

It could be used as one, and that is the strongest objection to it. The
[Advisory Group on Mathematics and AI](https://agmai.org/) asks AI companies to announce results only
together with their proofs. A sealed proof does not meet that standard.

TauSeal is meant for announcements that would otherwise come with nothing. Three choices keep it from
becoming more than that. The wait is short. It cannot be extended, even by the author. And a claim that
fails stays visible.

## How it fits with Palomar

[Palomar](https://palomar-registry.org/about) is a public registry of Lean-checked results. It lists
proofs that are already public. TauSeal covers only the time before that. Once a deposit opens,
`tauseal export` writes it in the layout that Palomar expects, and its authors can submit it there.
Palomar decides for itself what to register.

Palomar also plans *confidential submissions*, for papers under review at a journal. Those serve a
different need: Palomar can read them, their existence is not public, and they have no opening date.

## Status

This is a prototype, and its code was written by an AI model, Claude. No human expert has audited it
yet. [What you must trust](SECURITY.md) lists every assumption, and the [README](README.md) shows how to
use it. TauSeal is not affiliated with Palomar, AGMAI, drand or Lean.
