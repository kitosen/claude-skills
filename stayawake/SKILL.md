---
name: stayawake
description: Keep this agent awake/alive across a long span by scheduling many background-shell wake-up timers up front. Use when the user runs /stayawake <interval> <length> (e.g. "/stayawake 1h 1 week") or asks to "stay awake", keep the session alive, or set heartbeat/keep-alive timers over a duration. Schedules one timer per interval so the agent is woken every <interval> for the whole <length> and never sits idle longer than the interval.
---

# stayawake — keep the agent alive over a span via up-front wake timers

Invoked as: **`/stayawake <interval> <length>`** — e.g. `/stayawake 1h 1 week`, `/stayawake 30m 2 days`,
`/stayawake 15m 8h`.

The goal: the agent must never sit idle longer than `<interval>` at any point across the whole `<length>`.
We guarantee that by scheduling **one background-shell timer per interval, ALL UP FRONT** — not a single
self-rechaining timer. Up-front scheduling is robust: if any single tick is missed or its relaunch is
skipped, every other tick is still independently scheduled, so the agent cannot accidentally fall asleep
for the rest of the span.

## How it works (example: `/stayawake 1h 1 week`)
- interval = 1h = 3600s, length = 1 week = 604800s
- N = length ÷ interval = **168 ticks**
- Launch **168** background shell timers. Timer *k* (for k = 1..N) sleeps `k × interval` seconds, then
  echoes a tick marker. So they fire at +1h, +2h, +3h, … +168h — exactly one every interval for the whole
  week.
- Each timer is tracked, so its completion fires a notification that **wakes the agent**.

There is **NO cap** on N — schedule exactly as many as `length ÷ interval` yields, however large.

## Steps to execute when invoked
1. **Parse `<interval>` and `<length>` to seconds.** Accept tokens like `s/sec`, `m/min`, `h/hr/hour`,
   `d/day`, `w/week`, with optional spaces ("1 week" = "1w").
2. **Compute N = length_secs ÷ interval_secs** (integer floor). If N < 1, tell the user the length is
   shorter than the interval and stop.
3. **Launch N background timers, all up front.** Each must be its own background shell call (that is what
   makes its completion wake the agent — a detached subshell or a single looping script will NOT wake the
   agent). Timer *k* command:

   ```bash
   sleep <k*interval_secs>; echo "STAYAWAKE TICK <k>/<N> (every <interval> across <length>)"
   ```

   🔴 **LAUNCH ALL N SHELLS AT ONCE.** Put **every** background launch in a SINGLE message — fire off all
   N timers in one shot, do NOT dribble them across many messages. If N is very large, use the fewest
   messages physically possible until all N are launched. Confirm to the user how many ticks were
   scheduled and the first/last fire times.

4. **On each tick (when a `STAYAWAKE TICK k/N` notification fires):**
   - Do any held/pending work, or simply stay alive and continue holding.
   - Do **NOT** notify the user on a tick. Ticks are a silent keep-alive heartbeat.
   - Do **NOT** relaunch the tick — it is one-shot, and all the other ticks are already independently
     scheduled. When tick N fires, the stay-awake span is complete.

## Notes
- Up-front, not chained: every tick is scheduled independently at invocation time.
- Silent: ticks never message the user.
- No cap: schedule the full N no matter how large.
- A tick firing is just a wake — combine it with whatever the agent should be doing (holding, working,
  monitoring). The skill only provides the heartbeat.
