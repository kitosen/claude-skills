---
name: keepalive
description: RULE — never let a standing background command/monitor/timer/watcher stay down. The instant any of them is reaped, killed, crashes, or exits (by the harness, a suspension, a crash, a mass task-stop, your own mistake, anything), relaunch it immediately. Trigger whenever a background task-notification reports killed/completed/failed for any monitor/timer, at every check-in, and any time you notice one is not running.
---

# keepalive — standing commands NEVER stay down

## The rule
**DO NOT KEEP COMMANDS DOWN WHATSOEVER. IF THEY GET REAPED 1000 TIMES, RELAUNCH IT A 1001ST TIME. NO
EXCEPTIONS.**

## What this means
Every standing background command — a disk monitor, a heartbeat, a reload timer, a recurring alarm, any
watcher — MUST be running at all times. The instant ANY of them is reaped, killed, crashes, exits, is
stopped by a mass task-stop, or you merely notice it is not running: **relaunch it immediately, before
anything else.**

- "It keeps getting killed," "it's futile," "the harness is reaping tasks," "everything just got
  stopped," "we're winding down" are **NEVER** reasons to leave a command down. They are reasons to
  relaunch it AGAIN.
- Reaped/killed 1 time → relaunch it the 2nd. Reaped 1000 times → relaunch it the **1001st**. Forever.
- A dead disk monitor = the disk fills unnoticed and crashes real work. A dead safety monitor = a real
  problem could sit unnoticed. A dead alarm = scheduled rollovers never happen. There is no acceptable
  window of "down."
- On EVERY background task-notification that reports a monitor/timer as killed/completed/failed: relaunch
  that command FIRST, in that same turn.
- This holds even when work is "stopped for now" — infrastructure monitors are safety, not work, and stay
  up regardless.

## No exceptions
There is no state — stop, wind-down, idle, error, mass-kill — in which the correct action is to leave a
standing command down. Relaunch. Every time. Forever.

## When genuinely resting (the user said to rest / stand down, no active task work)
**The activity-cadence timers (a 1-minute heartbeat, a 10/20-minute reload timer) are NOT needed while
resting** — let them lapse. They exist to drive active work and cadence; during rest there is no work to
churn, so relaunching them every minute is pointless overhead.

**What DOES stay alive during rest — the safety infrastructure, always (this is the real keepalive):**
whatever monitors protect against silent damage (a disk-full monitor, any safety watcher) and any
scheduled rollover alarm.

So: rest = keep the safety infrastructure up, and let the activity/churn timers lapse. The instant you
resume active work — or the user messages — bring the churn timers back per the normal launch list.
