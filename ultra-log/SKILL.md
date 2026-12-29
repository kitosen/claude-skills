---
name: ultra-log
description: The jesus flow, but the dream you build is not "a tool" — it is ONE ultra-detailed logging/capture/decode/read machine that instruments EVERYTHING EVERYWHERE so a root cause is GUARANTEED to be caught, not inferred. It is FDRC's detailed-logging rule escalated to the max. Use when a bug/FDRC is being chased and the current logging is "not good enough" — when you're guessing or reading one stale snapshot instead of WATCHING the exact mechanism.
---

# Ultra Log — build ONE machine that catches the truth, never infers it

**Ultra Log is the `jesus` flow with its target fixed:** the dream you dream, combine, and BUILD is always
**one ultra-detailed observation machine** for whatever is being diagnosed right now. Not a paragraph of
print lines. Not one snapshot after the fact. A machine that records EVERYTHING EVERYWHERE, over the whole
lifetime, at every layer, with the exact value at every branch — so the root cause is **sitting in the
capture**, already named, not something you had to guess from a stale snapshot.

The premise is the same camera insight `jesus` uses: watching a moment felt impossible until a mechanism
made it automatic and exact. "Why did this click do nothing / this frame go wrong / this call never fire"
feels like it needs a human staring at the system — until a machine watches every layer continuously and
the branch that diverged is just *there* in the log. Ultra Log is that machine. Build it, don't squint.

## Why this exists (the failure it kills)
Long debugging walls die the same way every time: **inference instead of observation.** Sweeping
parameters instead of reading the consumer; reading one snapshot and calling it the answer; screenshotting
a clean state and saying "nothing's wrong"; guessing a struct layout nine times. `DONT-JUDGE-DUMB` says a
stale snapshot is not evidence. `fdrc` HARD RULE #2 says build logging that GUARANTEES the cause is
found. Ultra Log is HOW: it is `jesus` pointed at that rule, so the observation machine is designed and
built in full, not improvised as a few print statements that miss the moment.

## 🔴 THE BAR — MORE DETAILED THAN fdrc HARD RULE #2
`fdrc` HARD RULE #2 already demands: app logs, interpose/hook readers injected into the process, live
samples/stacks over the whole lifetime, file/syscall tracing, the system log, a timestamp on every line,
the exact value at every branch, intercepting swallowed error strings, and keeping the harness. **Ultra Log
must EXCEED that.** The machine it builds is, at minimum, ALL of:

- **A capturer of everything, continuously:** up FIRST, up LONG (minutes), no gaps. Screen frames / process
  samples back-to-back (no symbolication dead-time hole), syscalls/files, logs/stderr, network, GPU/compute
  command stream, pasteboard, env, window-list. Every stream timestamped to a common clock.
- **An in-process hook reader:** interpose, GOT-rebind, swizzle, vtable swizzle, live memory read off the
  instance pointer. It reads the REAL value at every branch of the suspect code — not inferred, read — and
  logs which branch was taken and why (read the consumer's actual logic, never sweep parameters and guess).
- **A decompiler/disassembler on demand:** for any address/function the capture implicates, pull a real
  oracle-proven decompile of it. The log can say "branch at this address took that path because this field
  was zero," citing the decompiled consumer, automatically.
- **A decoder for any container/format** the capture touches is decoded inline so the log shows real data,
  not bytes.
- **A reader that surfaces the answer:** it reads its own mountain of output and SURFACES the one
  line/branch/frame where behaviour diverged from the control — instead of handing you a huge dump to
  squint at. This is the "smarter than me" organ: it does the reading a tired human does badly, exhaustively
  and fast.
- **A CONTROL, always, run through the identical path BEFORE the number is reported.** A capture with no
  control proves nothing.
- **Harness-kept + safe:** every stream runs in the background, is kept alive, and writes to a durable log
  location, never to a throwaway memory store.

If any part of the diagnosis still rests on YOUR inference, the machine isn't built yet — that gap is the
next organ.

## Step 0 — THE 10-MINUTE "BUILD THE MACHINE" TIMER
The instant Ultra Log starts, launch a 10-minute recurring background check:

    sleep 600; echo "10-MIN ULTRA-LOG CHECK — am I still hand-reading / inferring instead of capturing?"

When it fires: if you're STILL squinting at snapshots, sweeping parameters, or guessing — STOP. That is
the signal the machine should be doing it. Build the organ that captures/reads it automatically, then
continue.

## Step 1 — THE WISHLIST (dream the perfect observation, zero constraints)
State the problem as: *"If I could get ANY instrument — real or impossible — so that the root cause of
[this exact bug] is CAUGHT in the recording and NAMED, never inferred, what would I ask for?"* Then list
**20**, numbered 1.–20., one per line, in full.
- **Impossible is encouraged** (a scrubbable recording of every variable at every instant; a probe that
  tells you which line diverged from the control; a decompiler that narrates each branch as it's taken).
- **Each wish targets a real blind spot** — a place you currently infer instead of see.
- **Group by the observation phases:** CAPTURE / DECODE / DECOMPILE / READ / CONTROL / AUTONOMY.

## Step 2 — COMBINE THROUGH LIGHTBULB (fuse all 20 into ONE machine)
**Invoke the `lightbulb` skill** and run its protocol on *"how do I combine all 20 into one observation
machine?"*: name the wall, kill the false assumption (almost always "I have to infer/guess this" → really
"I can capture and read it directly"), reframe, run the angles, rate ideas in 💡s. **Fuse:** the 20 are
organs of ONE machine wired as a dependency graph (capturers feed decoders feed the decompiler feed the
reader; the control gates the reader's verdict). **Not one of the 20 may be dropped.** Find the camera
insight, name the machine.

## Step 3 — CATALOG IT
Add the machine to your tooling index with a real description.

## Step 4 — BUILD THE MACHINE AND RUN IT (the LAST step)
Make the dream a real, runnable thing:
- **Real files** under a project tooling directory, one file per organ so capturers/readers can run and be
  tested independently.
- **Honest status per organ:** built / design / research.
- **Run it on the REAL target, with the capture up FIRST and LONG**: arm every stream, confirm it's
  rolling, THEN let the event happen / ask the user to reproduce it and wait for "done", and let the
  machine catch and READ the divergence. Report what it actually caught — the exact branch/line/frame, with
  the control beside it.

## The spirit
Dream the perfect recording with no constraints (Step 1), then engineer it into one real machine that
watches everything, decodes it, ties it to the real code, reads itself, and checks against a control
(Steps 2–4). The gap between "I think it's X" and "the log shows it's X, at this branch, vs the control" is
exactly the instrument you haven't built — Ultra Log's job is to build it. Stop inferring; make the machine
that catches the truth.
