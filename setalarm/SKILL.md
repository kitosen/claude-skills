---
name: setalarm
description: Set a wall-clock alarm that fires at a specific TIME OF DAY. Use when the user says "set an alarm", "wake me / resume at <time>", "at 7:30 do X", or any one-off "fire at this clock time" request. Launches a background shell that watches the real datetime and EXITS the instant that time-of-day arrives — NOT a fixed "sleep <duration>". Suspend-proof: it compares the current wall clock to the target datetime, so it fires correctly even if the machine slept.
---

# setalarm — a real wall-clock alarm as a background shell

An alarm must be a **background shell command** that fires when the **actual time of day** happens —
**NOT** `sleep <seconds-until-alarm>` (a big fixed sleep drifts / never fires if the machine suspends).
Instead: read the **real datetime** on a short poll and **exit the moment `now >= target`**. The shell's
EXIT is the wake signal that re-invokes you.

## The command (this exact shape)
Run as a background shell. Set the target as an absolute datetime **with the timezone offset**:

```bash
node -e 'const t=new Date("2026-07-03T07:30:00-05:00").getTime();(function c(){const n=Date.now();if(n>=t){console.log("⏰ ALARM 2026-07-03 07:30 — <what to do>");process.exit(0)}setTimeout(c,Math.min(30000,t-n))})()'
```

Why this satisfies the rule:
- **Datetime-driven, not duration-driven:** the exit condition is `Date.now() >= target.getTime()` — it
  checks the *actual* clock each tick, it does NOT pre-compute "sleep N seconds."
- **Suspend-proof:** if the machine sleeps for hours, on wake the very next tick sees `now >= target` and
  fires immediately (a fixed `sleep` would have overshot silently).
- **Not a scheduled/cron task:** it's a plain background shell whose completion fires a notification that
  wakes you — not something that only fires while idle or that dies on restart.
- `setTimeout(c, min(30000, t-n))` is only the **poll cadence** (≤30 s, and it shrinks to land exactly on
  target near the end) — it is NOT the alarm duration. This is a re-check loop against real time, not a
  `sleep`-until-alarm.

## Steps to execute when invoked
1. **Parse the target** to an absolute datetime in the user's timezone with the correct offset. If only a
   time-of-day is given, assume the **next** occurrence of that clock time (today if still future, else
   tomorrow). Confirm the resolved datetime.
2. **Launch the command above** as a background shell, with a clear message stating the time AND what to
   do when it fires (so future-you knows the intent on wake).
3. **Tell the user** the alarm is armed and for exactly when.
4. **On fire** (the background task completes with the ⏰ line): do whatever the alarm was for.

## Notes
- One background shell per alarm. Multiple alarms = multiple shells.
- Relaunch after a restart (background shells die on restart) — the target datetime is absolute, so just
  re-run the same command.
- For a recurring keep-alive heartbeat use the `stayawake` skill instead; `setalarm` is for a single "fire
  at this clock time" event.
