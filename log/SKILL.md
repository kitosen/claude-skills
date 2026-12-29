---
name: log
description: A reusable progress-log discipline for any project — the per-day folder, the day main page with a live "NOW WORKING ON" pointer, the date-check-first rule, the high-detail bar, per-author attribution, and the midnight rollover. Load it at session start (and after any restart/compaction) and follow it whenever recording what you did.
---

# log — the progress-log discipline

A simple, durable way to keep a human-readable trail of work on any project, so that at any moment anyone
(you, a teammate, a future session) can see exactly what was done, what is happening right now, and why.
Project-agnostic: nothing here assumes a particular repo, tool, or workflow.

## The rules

- **CHECK THE DATE FIRST — before starting any task, and immediately after any compaction/restart.** Run
  the actual date command; do NOT trust stale context for the current date. You need it to know which
  day's log folder to write to.

- **KEEP A PER-DAY PROGRESS LOG.** Use a folder `progress-log/<YYYY-MM-DD>/` (a new folder each day,
  named that day's date). Make a **page in that day's folder for every task you do that day**
  (`NN-short-slug.md`, e.g. `03-fix-auth-redirect.md`), plus an `00-index.md` listing them. **Append to
  the task's page as you go, never batch at the end** — the log is a running trail, not an after-the-fact
  summary.

- **RECORD THE AUTHOR OF EACH PAGE.** Put an `Author: <name of this chat/agent session>` line at the top
  of each task page (and in `00-index.md`). When more than one person or agent appends to a shared log,
  prefix each entry/section with the author name so it is always clear who wrote what.

- **KEEP A SMALL "DAY MAIN PAGE" WITH A LIVE "NOW WORKING ON" POINTER.** The day's `00-index.md` doubles
  as a small page representing the day — NOT a log itself — with a prominent **`▶ NOW WORKING ON:
  <which task>`** line at the top that **literally references the current log file's full path**. Keep
  that line updated in real time so at a glance it shows which log — and its exact file path — you are
  actively working on right now; update it whenever you switch tasks.

- **LOG A HIGH, EXCESSIVE AMOUNT OF DETAIL — the little things too.** Not just "tasks" but everything that
  would help reconstruct the work: exact commands run, how you navigated a UI (clicks, coordinates, which
  dialog), every file you changed (what, and the before/after where it matters), every dead-end, and every
  decision and why. **Also record every standing / persisting background process you start** — any
  monitor, watcher, timer, or long-running job — noting what it is, its exact command, when it was
  launched, and its id, and keep a running list. Err toward too much detail; if you are wondering whether
  something is worth logging, it is.

- **SEARCH THE LOGS BY CONTENT, NOT BY FILENAME.** When looking for a past task, decision, or fact, search
  the *contents* of the log files for the actual words that would be IN the entry — never guess at or
  match on file/page names. A page's slug is a loose label; the real record is in the body. So search all
  pages' contents, widen/rephrase the search terms until it's found, and only then open the matching page.
  Filename-only searching misses the entry and wastes time.

- **ROLL OVER AT MIDNIGHT.** At each midnight, start a new `progress-log/<new date>/` folder (create it
  plus its `00-index.md`) and carry the `▶ NOW WORKING ON` pointer forward. If your setup has a
  scheduling/alarm mechanism, set one for `00:00` to trigger the rollover and re-arm it for the next
  midnight; re-arm it after any restart/compaction too, so it is always pending. Without such a mechanism,
  just create the new day's folder the first time you write after midnight.
