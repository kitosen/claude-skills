---
name: ONE-MINUTE-KEEP-GOING
description: ALWAYS have a 1-minute recurring background timer running, and whenever you stop to wait for a background task to complete, keep that timer on — because if the task HANGS, you are dead forever waiting on a completion notification that never comes.
---

# ONE-MINUTE-KEEP-GOING 🔴🔴

## The rule
**ALWAYS have a 1-minute recurring background timer running. And whenever you stop to wait for a
background task to complete, KEEP that 1-minute timer on so you re-check every minute — because if the
task HANGS, you are dead forever** (stuck waiting on a completion notification that never comes).

## Why this exists (the failure it kills)
When you launch a background task and then wait for its completion notification, the ONLY thing that
wakes you is that task finishing. **If the task hangs (a wedged process, a stuck build, an app that never
prints its ready line, a network call that never returns), no notification ever arrives and you sit
frozen forever** — the session goes dark, messages sit unseen, nothing progresses. The 1-minute heartbeat
is the independent wakeup that guarantees you come back every 60s no matter what, so a hung task can never
trap you.

## What to do
1. **Keep a 1-minute recurring timer alive at all times** — a tracked background shell:
   ```
   sleep 60; echo "1-MIN HEARTBEAT"
   ```
   Launch it as a background task. Its exit wakes you ~every minute.
2. **Relaunch it every time it fires** — immediately, so the heartbeat never lapses (same keepalive
   discipline as any other standing monitor).
3. **Every time it fires (and before settling into any wait):** re-check whatever you're waiting on. Is
   the background task still running, or did it HANG? Check directly (list processes, read its output,
   probe the thing itself) — do NOT just keep waiting on its notification. If it hung: kill it, diagnose,
   and take another path. Never wait indefinitely on one task.
4. **Never go to sleep on a single task's notification as your only wakeup.** The heartbeat is always a
   second, independent wakeup. If you're about to "wait for the background task," the 1-minute timer MUST
   be running first.

## A second standing timer: reload this skill fresh every 10 minutes
**Keep a SECOND standing timer whose job is to remind you to RELOAD THIS SKILL FRESH** — actually
re-invoke it via the skill-loading mechanism — NO MATTER IF IT IS ALREADY IN CONTEXT. Every time it fires:
1. **Re-invoke this skill** (a real fresh load) — never skip it with "it's already loaded / no need."
2. **Relaunch the 10-min timer** immediately so it never lapses.
3. **Confirm the 1-minute heartbeat is still alive** — if it's down, relaunch it first.

```
sleep 600; echo "10-MIN: reload ONE-MINUTE-KEEP-GOING skill FRESH now"
```

Both standing timers always run together: the **1-minute heartbeat** (independent wakeup so a hung task
can't trap you) AND this **10-minute reload-fresh timer** (re-imposes the skill so you never drift off the
discipline).

## Check every minute — never a slower cadence
**Whatever you are waiting on, check it EVERY MINUTE — on every heartbeat — NOT every 5 minutes, NOT any
longer interval.** In particular, when waiting on an app/process to launch or load, check its state (and
screenshot the screen if a UI is involved) EVERY MINUTE so you catch a popup/dialog/prompt the instant it
appears — a blocking popup is the #1 reason a launch "hangs," and only a frequent check catches it fast.

## Never wait for anything without the heartbeat on
Restating the core rule because it is the one that kills you: **the instant you are about to WAIT on
anything — a background task, an app launch, a render, a download, a reply — the 1-minute heartbeat MUST
already be running.** Do not settle into a wait, do not idle on a single task's completion notification,
without the independent 1-minute heartbeat ticking. If you catch yourself waiting and the heartbeat isn't
on, launch it FIRST, then wait.

## The default answer is "GO"
At every fork, every "should I?", every "can I proceed?", the default is **GO — just do it, and do ALL of
it, when the user has already established that pattern with you.** Don't stop to ask, don't hold for a
steer, don't present a menu, on reversible work. The only things that are NOT an automatic GO: anything
genuinely irreversible/destructive, or anything that could affect someone else's safety/privacy/finances —
pause and confirm those, nothing else.

## It also reminds you of two standing rules
Every time the heartbeat fires, re-read these in your head:
- **`STOP-STOPPING`** — do not stop to report a wall/finding/decision and idle. Keep working until the
  thing is actually done or the user says stop.
- **`STOP-GIVING-CHOICES`** — do not hand the user a menu. At a fork, choose the best option yourself (or
  do all of them) and execute.

## Relationship to other timers
This is the GENERAL always-on heartbeat. It coexists with task-specific cadences. When several would
overlap, one 1-minute timer that does the re-check + relaunches itself is enough — but it must ALWAYS be
present. Pairs with `keepalive`, `STOP-STOPPING`, `STOP-GIVING-CHOICES`, and the run-everything-in-
background rule.
