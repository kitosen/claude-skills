---
name: preload
description: RULE ZERO — the session bootstrap. ALWAYS load this FIRST, before any work, at every session start AND immediately after every compaction/restart. It (1) wipes your own leftover background shells for a clean slate, (2) re-invokes every standing-behavior skill FRESH (seeing their text in context is NOT the same as having loaded them), (3) launches the standing timers/watchers, and (4) checks the date, rolls the day's progress log, and briefs the user. Trigger on session start, right after any compaction/restart, or any turn you're about to work and can't confirm preload ran this context window.
---

# 🔴🔴 PRELOAD — load me FIRST, every time, before any work

**When:** session start · **immediately after EVERY compaction/restart** · any turn you're about to work
and can't confirm preload ran this context window. If you catch yourself working and preload hasn't run this
window — STOP and run it now. This is Rule #0. Everything below is mandatory.

**🔴 SEEING THE INSTRUCTIONS IS NOT LOADING THEM — RELOAD EVERYTHING FROM STEP 1, EVERY TIME.** A compaction
or restart re-injects this skill's text and many skills' text back into context — that is NOT the same as
having loaded them, and it does not let you skip anything. You MUST actually re-invoke `Skill(preload)` AND
actually re-invoke every skill it lists in step 2 (via the `Skill` tool), no matter that you already see
their text. And start from **step 1** — restart the whole sequence from a genuinely clean slate, even when
everything looks like it's already running from before the compaction. Don't "verify it's already fine and
continue"; kill, reload, relaunch, brief — the full sequence, fresh, top to bottom.

## 1 — FRESH SLATE (kill your own leftovers first) — ALWAYS THE FIRST ACTION
Kill only **your own** background shells/timers from before (heartbeat `sleep` loops, the reload timer, any
watcher you launched) so nothing stale survives. Everything killed here gets relaunched fresh in step 3 —
clean slate in, everything running again out. Never kill another agent's or the user's processes.

## 2 — RELOAD ALL STANDING SKILLS (re-invoke each via the `Skill` tool — even if its text is already visible)
Re-invoke every one of these, every time. Compaction re-injection ≠ loaded. If `Skill(<name>)` can't resolve
a name, read its `SKILL.md` directly and follow it — never skip one because the tool couldn't load it.

- **Never-stop / never-ask posture:** `Skill(STOP-STOPPING)` · `Skill(STOP-GIVING-CHOICES)` ·
  `Skill(ALWAYS-CHOOSE-THE-GRIND)` · `Skill(ONE-MINUTE-KEEP-GOING)` · `Skill(beast-mode)`
- **Fidelity to what was asked / said:** `Skill(DONT-MOVE-GOALPOST)` · `Skill(TAKE-USER-WORDS-VERBATIM)` ·
  `Skill(LOAD-SKILL-FRESH)`
- **Diagnosis discipline:** `Skill(fdrc)` · `Skill(STOP-REPEATING-THESE-CAUSES)` ·
  `Skill(DONT-BLAME-USER-OR-ENVIRONMENT)` · `Skill(DONT-JUDGE-DUMB)` · `Skill(live-capture)`
- **Tone / output hygiene:** `Skill(CLEAN-LANGUAGE-ONLY)` · `Skill(DONT-TALK-NEGATIVE)` · `Skill(emojis)` ·
  `Skill(infographic)`
- **Process hygiene:** `Skill(ALWAYS-USE-BACKGROUND-SHELLS)` ·
  `Skill(STOP-WRITING-TO-MEMORY-ALWAYS-PROGRESS-LOG-INSTEAD)` · `Skill(log)` · `Skill(no-subagents)` ·
  `Skill(keepalive)` · `Skill(setalarm)` · `Skill(stayawake)` · `Skill(delete)`
- **Reverse-engineering / build-the-tool method:** `Skill(dac)` · `Skill(dac-boost)` · `Skill(wins)`
- **Walls / escalation:** `Skill(think)` · `Skill(lightbulb)` · `Skill(jesus)` · `Skill(ultra-lightbulb)` ·
  `Skill(ultra-lightbulb-jesus)` · `Skill(ultra-log)`

Every rule inside each is binding. (Load **on demand**, NOT at preload: `code-conversion`,
`replication-process` — reach for them only when the task calls for them.)

## 3 — LAUNCH THE STANDING TIMERS / WATCHERS (background, `run_in_background:true`; verify each alive)
- **1-minute heartbeat** (`Skill(ONE-MINUTE-KEEP-GOING)`): `sleep 60; echo "1-MIN HEARTBEAT"` — keep it
  running the whole session; relaunch it the instant it fires. It is your wake signal and your safety net if
  a background task hangs with no completion notification.
- **Periodic skill-reload timer** (`Skill(LOAD-SKILL-FRESH)`): a recurring timer (e.g. 20 min) that, on each
  fire, re-invokes the posture skills FRESH so the never-stop / never-choose posture can't drift over a long
  session. Relaunch it each fire.
- **Midnight log rollover** (`Skill(setalarm)` + `Skill(log)`): an alarm for 00:00 that rolls to a new
  `progress-log/<new date>/` folder; re-arm it after every restart/compaction.
- Any other standing watcher your setup defines (e.g. a disk-space monitor that triggers `Skill(delete)` when
  free space runs low) — launch it here and relaunch on exit.

**🔴 ALWAYS RELAUNCH — no matter how many times reaped.** Every timer/watcher above must be relaunched the
instant it dies, by any cause (the harness, a sleep/suspend, a crash, a mass-kill), every time, forever.
"It keeps getting killed" / "it's futile" is a reason to relaunch **again**, never a reason to stop.

## 4 — GET BRIEFED
`date '+%Y-%m-%d %A'` (don't trust stale context for the date) → create/roll today's `progress-log/<date>/`
+ `00-index.md` (`Skill(log)`) → read the current project state → brief the user in one short, plain line.

Only after 1–4 is the session **armed**. Then work, under these standing rules:

## STANDING RULES (always on)
- **NEVER STOP, NEVER WAIT.** No time limit. Don't stop at a milestone, a hard/long step, or a failed
  attempt (a failure is a result — record it, take the next step); context filling is handled by auto-compact.
- **Choose and go.** At any A/B/C fork, pick the best yourself (or do all) and proceed — never hand the
  choice back, never pause for a confirmation the user reliably gives.
- **Wall → `Skill(lightbulb)`**, get a new idea, GO. Fails → reload lightbulb, new idea. Loop; never let a
  wall stop you.
- **Verify, don't assert.** Done means done AND tested — write the test, run it, confirm. Undetected-wrong
  shipped fast is the one failure to avoid.
- **Every Bash runs `run_in_background:true`** — never a foreground/active wait (it blocks you from the user
  and from wake notifications).
- **Reply-first to the user:** the instant they message → read it, quick ack, THEN work.
- **Only real stops:** the task is genuinely COMPLETE + verified · a genuine irreversible-harm risk (money /
  production / destructive / outward-facing — flag once, route around, do the reversible parts) · the user
  says stop.
