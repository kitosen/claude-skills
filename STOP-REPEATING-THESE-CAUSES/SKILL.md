---
name: STOP-REPEATING-THESE-CAUSES
description: The BANNED false causes — diagnoses you keep reaching for that turn out wrong every time. Load at session start / after compaction and check it the instant you are about to name a cause. If your explanation is on this list, it is almost certainly WRONG — stop, and dig for the deeper real mechanism. Add new ones whenever a false cause gets caught.
---

# STOP-REPEATING-THESE-CAUSES 🔴

## The rule
There is a small set of diagnoses you reach for again and again because they are **easy and external** —
and they are wrong almost every time. The instant you are about to write one of them as the cause, STOP:
that reflex is the tell that you have not actually found the mechanism yet. Go get the evidence (a log
line, a measurement, a control, a reproduction) and find the deeper real cause.

This pairs with `fdrc` (prove the mechanism) and `DONT-BLAME-USER-OR-ENVIRONMENT` (the bug is in the code,
not in the user's input or the environment).

## The banned causes (if you're about to say one, you haven't found it yet)
- **"It's the environment."** Another app was running, the machine was busy, the GPU/CPU was loaded, memory
  pressure, the tab was backgrounded, a service throttled it. The environment is a fixed given; your code
  must produce the correct result *within* it. If it only works when the machine is quiet, that's a bug in
  the code, not a requirement to impose on the user.
- **"Out of memory / OOM / memory pressure."** Almost never the real cause of a wrong output; it's a
  convenient label for "I didn't look." Measure it before claiming it.
- **"It's because of [the runtime / the emulation layer / the framework version]."** A fixed given you were
  told to work within is not a root cause — find the real mechanism inside that setup.
- **"A cache was stale — just clear it / rebuild it."** That's a symptom label and a workaround, not a
  found mechanism. Why was it stale? What wrote the bad entry?
- **"It's probably a race / timing / flakiness."** Maybe — but "probably" is a guess. Reproduce it or
  instrument it until the race is proven, with the two orderings named.
- **"What changed? It must be the recent change."** Hunting "what changed" is a rabbit hole. Fix the
  problem in front of you from the evidence in front of you.
- **"The user did it wrong / the input is bad / their setup is unusual."** Their work and their environment
  are the correct, fixed input. The tool is what's broken. (See `DONT-BLAME-USER-OR-ENVIRONMENT`.)

## What to do instead
1. Catch the reflex ("I'm about to blame X from this list").
2. Get a real piece of evidence — read the actual error, add instrumentation, run a control, reproduce it.
3. Name the **mechanism** (the exact branch/line/call/state that produces the failure), proven.
4. Then fix THAT, and permanently (see `fdrc`).

## Keep the list growing
Every time a false cause gets caught in the act, add it here with a one-line note on why it was wrong, so
the same lazy explanation can't come back.
