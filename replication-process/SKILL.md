---
name: replication-process
description: A disciplined process for faithfully replicating a reference implementation (porting/matching an existing system component-by-component when you have access to the reference's source or data). Use this WHENEVER the task is to reproduce/port/match an existing system and you have the reference material. Two named sub-processes — the 2-STEP translation process (read their source, translate line-by-line, verify identical output) and the 3-STEP judge-feedback process (find where they store it, diff your source vs theirs, is the judge right per the SOURCE?). Invoke this instead of eyeballing/guessing regions or chasing a visual judge blindly.
---

# Replication Process

Two processes for faithfully replicating a reference implementation. Apply them **per component**. The
golden rule underneath both: **find where the thing is actually built/stored in the reference's own source
or data — never color/shape a "region where you THINK it is."** Guessing regions (hand-picked bands, magic
offsets) is the failure mode; go to the source.

---

## The 2-STEP process — translate a component from the source

Use when building/porting a component from the reference.

1. **Copy their code.** Pull the reference's ACTUAL source for that component — the real logic, config
   values, data definition — not a paraphrase, not your memory. Put it in front of you verbatim.
2. **Translate it to your language, SECTION BY SECTION / line by line.** For **every single line**:
   1. Read their line.
   2. Write the equivalent in your language.
   3. Verify it produces **100% identical output** (or as close to 100% as possible).
   4. Only then move to the next line.

Extract the reference's EXACT values (constants, weights, transforms) from its data — measure/dump them,
don't hand-pick. Ship those, not guesses.

---

## The 3-STEP process — when a judge (or your own eye) flags a difference

Use when a review/judge/feedback says "ours doesn't match theirs on X." Do NOT immediately tune to satisfy
the judge. Instead:

1. **Where does the reference store this component?** Locate it in the reference's actual source/data (the
   asset bundle, the config, the data file).
2. **Compare OUR source code vs THEIR source code** for that component — line by line, value by value.
3. **Is the judge right ACCORDING TO THE SOURCE?**
   - **Yes** (the source supports the judge) → make ours as identical to the source as possible. The
     source usually tells you *why* and gives the exact fix (a value, a mislabeled variable, a missing
     term).
   - **No** (our values already match the source; the judge is imprecise or wrong) → do **NOT** deviate
     from the source to chase the judge. Note the residual traces elsewhere and leave the faithful value
     alone.

---

## Hard-won corollaries (why this process exists)

- **Judges are noisy.** They flip-flop, overstate, and are sometimes factually wrong. A flip-flop is a
  signal that the flagged axis is a red herring — check it against the source and move on.
- **Find where it's BUILT, don't guess a region.** If you're detecting a feature by a hand-tuned band/box
  and hoping, you're guessing. Go find the actual definition — the mask, the data channel, the config
  field.
- **Extract exact values live when static parsing fails.** Runtime-set values often aren't in the static
  file — hook the reference at render/run time to capture them.
- **Trigger the behavior to study it.** Can't tell how the reference builds a feature? Turn it ON in the
  config and run it — the reference shows you exactly how/where. Then diff with-vs-without to isolate it.
- **Be honest when the exact path is blocked.** If the faithful mechanism won't map onto your stack, say so
  plainly and propose alternatives — don't quietly ship a guess dressed up as the source.
