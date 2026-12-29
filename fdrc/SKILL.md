---
name: fdrc
description: FDRC = Find & permanently Disable Root Cause — F = FIND first, actually find the real root cause (proven mechanism), never patch around it, change things blindly, or keep investigating symptoms. Every bug you fix must have its true root cause found and PERMANENTLY neutralized so it can never recur without a human. A restart that "works now" is NOT a fix. Trigger on any bug/error/outage/"it's not working"/"why did X break".
---

# fdrc — Find & permanently Disable Root Cause

## 🔴🔴🔴 "fdrc this" = FIND THE ROOT CAUSE FACTUALLY, THEN PERMANENTLY BLOCK IT FROM HAPPENING AGAIN
When asked to "fdrc" something, it means exactly two things, in order:
1. **FIND the root cause FACTUALLY** — proven by evidence (a log line, a measurement, a control, a
   reproduction), never a guess.
2. **PERMANENTLY BLOCK IT FROM HAPPENING AGAIN.** Not "fixed this time" — a change that makes this exact
   failure structurally impossible in every future run (a code fix at the mechanism) **PLUS an automatic
   guard that detects it if it ever comes back and self-heals or fails loudly** (no human needed to
   notice). Verify the guard by reproducing the failure and watching the guard catch it. A fix with no
   guard is NOT a permanent block.

Both halves are required: a PROVEN cause AND a PERMANENT kill. A fix that only "works now" is half a fix.

## 🔴🔴🔴 HARD RULE #1 — FIX FACTUALLY, FROM EVIDENCE, NEVER FROM ASSUMPTIONS
**EVERY FIX MUST BE FACTUAL AND EVIDENCE-BASED — NEVER AN ASSUMPTION, A GUESS, OR AN INFERENCE.** Find the
actual error: read the logs directly (the app's own logs), and/or inject a reader into the process (a
hook, a live stack trace, an interpose) to capture what it actually does. Do NOT act on a hunch, a theory,
or "it's probably X" — prove the mechanism with a log line, a sample, or a measurement before you touch
anything. And do NOT go hunting for "what changed" — that is a rabbit hole; just fix the problem in front
of you from the evidence in front of you. If you catch yourself about to apply a fix you have not proven
from a log/sample/measurement, STOP — go get the fact first.

## 🔴🔴🔴 HARD RULE #2 — BUILD DETAILED LOGS THAT GUARANTEE YOU FIND THE EXACT ROOT CAUSE
**If the logs/instruments you currently have do NOT already pin the EXACT root cause, your FIRST job is to
BUILD logging that covers EVERYTHING, EVERYWHERE, so thoroughly that finding the exact mechanism is
GUARANTEED — then reproduce the failure through that logging.** Do not keep guessing, do not keep running
thin probes, do not settle for "no log appeared / it's silent." Silence is not an answer — it means the
instrumentation is not deep enough yet.
- **Cover every layer the failure could live in**, at once: the app's own logs; a hook/interpose logger
  injected INTO the process (log every relevant call + args + return); a live stack trace over the WHOLE
  lifetime (not a thin slice); file/syscall tracing for what it opens/writes; the system log for the
  process AND its helpers; the exit code/signal; env; every wrapper script's own echo trail.
- **Make the log detailed enough that the cause JUMPS OUT** — timestamps on every line, the exact value at
  every branch, the actual error string the code emits (intercept it if it's swallowed). "Exited 0 with no
  output and no log" is a GAP in your logging, not a dead end — inject a reader that records what it did in
  the seconds before it exited.
- **Keep the detailed-log harness** (a script/tool under the project) so the next failure of the same
  thing is instantly diagnosable — don't throw the instrumentation away after one use.

## 🔴 F = FIND — actually find the root cause first
The F is **FIND**, and it comes first. Before any fix: **actually find the real root cause** — the exact
mechanism that produces the failure, proven by evidence. NOT:
- **patching** around it (a workaround, a retry, a guard that hides the symptom),
- **changing things** to see if it goes away (toggling settings, swapping tools, editing inputs),
- **investigating symptoms** forever (describing what's wrong in more detail without ever reaching *why*).

A patch on an un-found cause is not FDRC; it just moves the bug. Find it, name the mechanism, prove it —
THEN permanently disable it. Pairs with `DONT-BLAME-USER-OR-ENVIRONMENT` (the cause is in the tool, never
in the user's work/environment) and `STOP-REPEATING-THESE-CAUSES` (banned lazy "causes").

## The one rule

**Every error or bug you fix must end with its ROOT CAUSE permanently disabled — so it can never happen
again without a human.** A fix that only restores service *right now* (restart it, kill+relaunch, clear
the cache, poke it) is **HALF a fix**. You are not done until the same failure is *structurally impossible*
or *self-heals with zero human involvement*.

**The test (ask it out loud on every fix):**
> "If I vanished right now and the user hit this exact situation next week with no way to reach me — would
> it block them?"

If the answer is anything but a confident **no**, you have NOT fdrc'd it. Keep going.

This is emphatic for anything the user relies on **remotely or when they cannot reach you** — a recurring
outage in that kind of system is the worst failure class there is.

## Why "it works now" is a trap

The most common failure in any project's history is a fix that treats the **symptom**:
- daemon wedged → "I restarted it" ✋ (it'll wedge again → build a health watchdog).
- agent dead → "I re-ran the starter" ✋ (it'll die again → make it auto-restart + auto-heal on boot).
- disk full → "I cleared caches" ✋ (fills again → a disk monitor + auto-clear loop).

A restart is the **first-aid**, never the **cure**. Do the first-aid to stop the bleeding, then find the
mechanism and kill it.

## The FDRC workflow (every bug, in order)

1. **Stop the bleeding.** Restore service now (restart/kill+relaunch/clear) so the user is unblocked.
2. **Find the TRUE root cause — not the surface.** Ask "why" until you hit the mechanism, with evidence:
   - *symptom*: a connection won't open → *surface*: a server returned an error → *cause*: a listener
     wedged after long uptime, process alive but deaf. The cause is "long-uptime listener wedge + nothing
     supervises it", not the surface error.
   - Verify the cause with a measurement (a probe, a log line, a reproduction), never a guess.
3. **Permanently disable it — build the guard.** Pick the mechanism that makes recurrence impossible or
   auto-healed:
   - **Health watchdog** (not just "is the process alive?" — probe what actually failed: a real upgrade/
     handshake, a real function call). A wedge leaves the process alive, so process-alive checks miss it.
   - **Supervised restart** for death; **auto-heal wired into startup** for things that get knocked out; a
     **config change** that removes the failure mode (lower a limit, raise a timeout, pin a value); or a
     **code fix** that makes the bad state unreachable.
4. **Make the GUARD itself durable** (a guard that dies is no guard):
   - Survives whatever can kill the main process (a separate process, a different location if the primary
     storage can be sealed/unavailable).
   - **Single-instance / locked** so it never double-launches.
   - **Survives reboot** and is **relaunched on reap**.
5. **Verify by SIMULATING the failure.** Don't assert — reproduce it and watch the guard heal it
   automatically within its cycle. If you can't make it self-heal in a test, it won't in production.
6. **Document + wire in.** Record the cause + the guard where the next session will read it; add a health
   line to startup verification so a future session confirms the guard is alive.

## Anti-patterns (never ship these)
- "Restarted it — fixed." (No guard → it recurs. Half a fix.)
- A process-alive check for a failure that leaves the process alive (a wedge). Probe the real symptom.
- A watchdog with no single-instance lock (races/double-launch).
- "Verified" by reading code, not by simulating the failure and watching it heal.
- Documenting the fix but not wiring a health check into startup.

**Bottom line: fix it now, then make it so this exact bug can never block the user again — and prove it by
breaking it on purpose and watching it heal.**
