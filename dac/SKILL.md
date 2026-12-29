---
name: dac
description: The master skill for DAC — a Decode/Extract/Decompile/Intercept/Pull discipline for turning a shipped app or binary you don't have source for into your own understood, verified, native rebuild (reverse engineering + faithful reimplementation). Load this whenever doing ANYTHING that touches that purpose — decompiling, extracting, intercepting, porting a function, rebuilding a component, verifying a rebuild bit-exact.
---

# DAC — the reverse-engineering-and-rebuild discipline

## What DAC is (purpose)

**DAC takes a shipped binary/app you don't have the source to, and produces your own understood,
provably-faithful rebuild of a piece of it.** It is an app-agnostic pipeline: the same process works on any
target, and each target is proof the pipeline works, not a one-off.

## DAC = Decode, Extract, Decompile, Intercept, Pull — all five must be strong

| letter | job | in plain terms |
|---|---|---|
| **D**ecode | make their formats readable | turn container/file/model/media formats into readable data |
| **E**xtract | pull the facts out | every symbol, class, string, flag, endpoint, RTTI name from every binary |
| **D**ecompile | machine code → readable code | turn shipped machine code back into C you can read AND recompile |
| **I**ntercept | watch it while it runs | catch what only exists at runtime — network, calls, files, GPU |
| **P**ull | fetch what isn't local | retrieve whatever a server/catalog holds that the local install doesn't |

A great decompiler with a weak extractor still leaves the target un-recovered. All five must be strong,
together.

## What success means (the bar)

Success is **a native, verified rebuild — produced fast, not slow.** Concretely, for any function/feature
of the target:
1. **Located** in the (possibly stripped) binary (symbol/RTTI/xref) — no human grepping line by line.
2. **Decompiled + auto-fixed** into compilable, behavior-preserving code (decompiler idioms, dropped
   args, intrinsics all handled by tooling, not by hand).
3. **Compiled** native for the target architecture.
4. **Oracle-verified** against the real function — call it at its real address, fuzz identical inputs into
   both the real thing and the port, diff the outputs. Proof, not vibes.
5. Any divergence **auto-localized** to the exact input/line and fixed, until mismatches are zero.

"Looks right" is not success. "Compiles" is not success. **Byte-identical to the real behavior, proven by
an oracle, and fast** is success. A step that works but takes a long time is NOT done — it's the next thing
to speed up.

## What DAC means (why it matters)

DAC is how a team that doesn't yet know how to build something ships a strong version of it anyway: let the
best-in-class existing system be the teacher, recover it completely and provably, then rebuild and innovate
past it. Every manual RE hour is a tax on that; DAC's job is to drive that tax toward zero. A strong DAC
means any competitor's or reference app is repointable input, not a wall.

## Load `dac-boost` for the operating discipline — ALWAYS

**Whenever you are doing anything that touches DAC's purpose (any of the five jobs, any port/rebuild/
verify), load and follow `dac-boost`.** That skill is HOW you do DAC without it taking forever:
- Name the manual step out loud, then build the tool that does it instead of doing it by hand.
- Never hand-do an RE step — build the tool that does it, so every future function/target is instant.
- The bar is speed: if a step keeps taking a long time, that is itself the thing to fix next.

`dac` (this skill) is the WHAT and WHY; `dac-boost` is the HOW. Load both for DAC work.

## Where DAC tooling lives

Put locate/decode/extract/decompile/intercept/pull/port/verify tooling in one project-level directory,
organized by which of the five jobs each tool does, so the next target repoints at the same tools instead
of getting a one-off script. Extend the existing tools rather than writing throwaway ones, so DAC's power
compounds and stays discoverable.
