---
name: live-capture
description: When diagnosing anything that only shows up at a MOMENT — a render, a glitch, a crash, a click, a playback, a network call — PUT THE CAPTURE UP FIRST, BEFORE anything happens, and keep it up LONG (minutes, continuously). Never set it up after, never set it up short.
---

# live-capture 🔴🔴

## The rule
**When diagnosing anything that only shows up at a MOMENT, PUT THE CAPTURE UP FIRST, before anything
happens, and keep it up LONG (minutes, continuously). Never set it up after, never set it up short.**

Have it up before the user even does or plays anything, and before you even tell them to. Never say "tell
them to do X, THEN start the capture" — put it up BEFORE, and put it up for long, because you can take it
down whenever you want, but you can't get back a missed capture.

## The one principle that drives it: the asymmetry
- **Taking a capture DOWN early = free.** You can always stop it the instant it's no longer needed. Zero cost.
- **A MISSED capture = unrecoverable.** The moment is gone forever; you cannot get it back.

So the math is one-sided: **always err massively toward capture-up-EARLY and capture-up-LONG.** A capture
that ran ten minutes too long cost nothing. A capture that started one second too late lost the whole
thing.

## The order is ALWAYS: capture first, THEN act / THEN tell the user
**NEVER** do: *"tell them to do X → then start the capture"* (the capture misses the first instance).
**ALWAYS** do: **start the long capture → confirm it's rolling → only THEN tell them to act**, OR just
keep it rolling and let them act whenever.
- The capture must already be running and covering the event BEFORE the event can happen.
- If you catch yourself about to type "do it and I'll capture," STOP — the capture should ALREADY be up.

## Wait for the user to say "done"
The watcher is ALREADY up before they do anything (above), so there is nothing to start on their signal.
They do the action, and when they're finished they say **"done"**. That is the signal to READ the capture
and analyze the window they just produced.
- **Capture up FIRST (always) → user does the action → user says "done" → THEN read/analyze.** Do not
  conclude or read results before "done" — until then the event may still be happening.
- 🔴 **When they say "done", that IS the result arriving — analyze the capture immediately.** Find the
  stretch of activity in the capture just before their message and read it.
- Keep the watchers rolling after "done" too (minutes) in case they repeat the action.
- 🔴 **If the "capture" is an ACTIVE one that CHANGES the user's environment** (e.g. it switches an output
  or a setting to run the test), do NOT engage that change silently when you arm it. Tell them plainly
  what it will change and engage it only for the test they're about to run, then tear it down the moment
  they say "done." Changing their environment unannounced is a failure.

## "Long means MINUTES" — continuous, not a short window
- A capture window is measured in **minutes**, not seconds. Default generously: **10–30+ minutes**, longer
  if the event is intermittent or you don't know when it'll fire. For something that happens "sometimes,"
  put it up for the whole session.
- It must be **CONTINUOUS** — no gaps the event can slip through. If the capture tool has dead time
  between samples, that gap is a hole the moment falls into. Cover continuously: longer per-grab windows,
  back-to-back grabs, or parallel capturers so there is always one actively recording.
- You can ALWAYS stop it early (it's free). You can NEVER recover what it wasn't up for.

## Applies to every capture kind
Live samples of a process, screenshots on a cadence, log watchers/tails, network traces, a hook/interpose
logger, a render watcher — all of it. Whatever the instrument, it goes up FIRST and LONG.

## The mentality
Be greedy about capture. Up early, up long, continuous, every time. Stopping early is always available and
always free; missing the moment is permanent. When in doubt: it's already too late to start it — so start
it now, and make it long. Pairs with `fdrc` (fix from a real captured mechanism, not a guess) and
`STOP-GIVING-CHOICES` (don't make the user coordinate timing — just have it up).
