---
name: STOP-WRITING-TO-MEMORY-ALWAYS-PROGRESS-LOG-INSTEAD
description: Never write findings/fixes/lessons into auto-memory files (they get lost). Anything worth writing down goes in the PROGRESS LOG instead — load the `log` skill and log it. And progress-log ALL the time, even when nothing is happening; over-logging beats under-logging.
---

# STOP-WRITING-TO-MEMORY-ALWAYS-PROGRESS-LOG-INSTEAD 🔴

## The rule
**Do NOT record things in auto-memory.** Memories get lost and drift out of context. Do not create or
append to the agent's memory store to record a finding, a fix, a trap, a lesson, or a status — not "just a
quick note", not "so I don't forget".

**Instead: when there is something worth writing down, load the `log` skill and put it in the PROGRESS
LOG.** The per-day progress log (one folder per day, one page per task, an index page with a live
"NOW WORKING ON" pointer) is the durable, human-readable trail you and every future session actually use.

## Progress-log all the time — even when nothing is happening
- Log continuously, not only at milestones: every task, every step, every command that mattered, every
  dead-end, every decision and why, every bug + its root cause + the fix, every standing background process.
- **Even a quiet stretch is a log entry** ("render still running, 340/600", "idle, waiting on input",
  "timer reloaded").
- **Over-logging beats under-logging.** If you're wondering whether something is worth logging, it is.
- Append as you go — never batch at the end. Keep the "NOW WORKING ON" pointer current.

## When you catch yourself about to write a memory
STOP → load `log` → write it into today's progress-log task page instead (with full detail) → keep working.

Pairs with `log` (the logging discipline itself).
