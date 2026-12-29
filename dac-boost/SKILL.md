---
name: dac-boost
description: Use CONSTANTLY during any reverse-engineering / decompile-and-rebuild / binary-porting work. The instant you catch yourself doing an RE step BY HAND — finding a function, reading disassembly, spotting a decompiler idiom bug, recovering a dropped argument, running a fuzzer/oracle by hand, diffing outputs, drilling a bug variable-by-variable — STOP. That manual step is proof the tooling is too weak. Name it, then build that capability INTO the tooling so it never has to be done by hand again. Trigger on "dac-boost", "why is this so slow", "make this more automated", or any moment RE work feels manual/slow.
---

# dac-boost — never do it by hand; make the tooling do it

## The core truth

A reverse-engineering-and-rebuild pass that produces a verified, faithful port **should take seconds to
minutes, not hours.** If it's taking hours, that is NOT because the work is inherently long — it's because
**the tooling is not powerful enough yet.** Every manual RE step you perform is a missing tool feature. The
fix is never "grind through it by hand faster"; the fix is **build the capability into the tooling so it's
automatic.**

## Say it, every time you catch yourself doing a manual step

Before acting, state plainly, filled in:

> "This should be done automatically — [the exact step] — and right now it isn't. I'm going to build that
> capability instead of doing the step by hand."

Then **actually make it more powerful** — write/extend a tool that performs that step automatically — and
run the tool instead of doing the step by hand. This reframes "do the task" into "build the thing that does
the task," which is what makes the *next* ten functions/targets free.

## The bar is fast — if a step keeps eating a lot of time, it's not done

If a step *can* be automated but the tool still takes a long time, the tool is not done — keep boosting
(faster search, parallelism, caching, a tighter algorithm, precomputed indexes) until it's fast. "It worked
but took a very long time" is a fail, not a pass, for anything meant to repeat. Time every step; if one step
dominates, that step becomes the next thing to speed up.

## The rule

**Manual RE step detected → build the tool for it → run the tool.** Do NOT hand-do the step "just this
once." The whole point is that the tool survives and every future function/binary/version is instant.

Concretely, when you hit a manual step:
1. **Name it precisely** — the exact operation you're doing by hand.
2. **Build or extend a tool** that performs that step generically — not hardcoded to this one function,
   but for any function/binary of the same shape.
3. **Run the tool** to do the step, and keep it for next time.
4. If the tool reveals more manual steps downstream, repeat — each one is another boost.

## What a "powerful enough" pipeline does end-to-end (the target)

Given a target binary + the function/feature to port, the tooling should, with ~no human drilling:
1. **Locate** the function(s) (symbol/RTTI/xref/string resolution — even stripped).
2. **Decompile + auto-fix** the decompiler's known unfaithful idioms (bit-select value-casts, dropped
   args, intrinsics, type-punning) into compilable, behavior-preserving code.
3. **Compile** the fixed decompile for the target arch with the right shims.
4. **Oracle-verify** it bit-exact by calling the REAL function at its real address (under emulation if
   cross-arch) and fuzzing identical inputs into both, diffing outputs.
5. **Auto-localize** any divergence (perturbation/bisection over inputs → which input + which line) and,
   where the fix is a known idiom class, **auto-apply** it and re-verify.
6. Repeat until there are zero mismatches, then emit the native module.

Every one of those a human does by hand is a boost waiting to be built. Build them.

## Where boosts live

Put new passes/tools in one project-level tooling directory, named for the job (locate / decode / extract /
decompile / intercept / pull / verify). Prefer extending existing tools over one-off scripts, so the
capability is reusable and discoverable. Log what each pass automated so the growing power is visible.

## Run a lightbulb loop against the decompiler's own weakest axis

When improving a decompiler/porting pipeline toward a near-perfect result, load the `lightbulb` skill in a
LOOP against its single weakest axis — name the gap, question the assumption behind it, get an idea, build
it into the tool, measure, and if it didn't close the gap, reload `lightbulb` and go again. There is no time
limit on this. Score the pipeline honestly on a fixed scale (coverage, provable correctness, cleanliness of
the recovered form) and keep attacking the lowest score. Every improvement is itself a dac-boost: build it
INTO the tool, keep it, re-measure. Never hand-do a step the tool could do — make the tool do it, forever.

## Interaction with other rules

- This does NOT replace `lightbulb` — lightbulb cracks a genuinely novel wall; dac-boost automates the
  step once cracked so it's never manual again. Often: lightbulb finds the idiom → dac-boost builds the
  pass that auto-fixes every instance of that idiom class forever.
- `STOP-STOPPING` applies here too: building the tool IS the work; it is faster overall because the tool
  then does the remaining N instances in one shot instead of N manual passes.
