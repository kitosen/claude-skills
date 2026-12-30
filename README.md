# Shareable skills

Generalized copies of this project's standing-behavior skills — same message, same strategies, with every
project-specific detail (names, places, tool/product names, specific incidents) stripped out. None of the
originals under `.claude/skills/` were touched; these are fresh, separate files.

## How to use
Copy each folder into your own `.claude/skills/` (global `~/.claude/skills/` or a project's local one).
Each `SKILL.md` has real frontmatter (`name` + `description`) so it loads like any other skill.

## What's in here (38 skills)

**Session bootstrap (load this FIRST):**
preload — Rule Zero: at every session start + after every compaction, fresh-slate your shells, reload all
the standing skills below, launch the heartbeat/reload/midnight timers, then brief. It lists only the skills
in this repo.


**Never-stop / never-ask / always-choose-the-grind posture:**
STOP-STOPPING, STOP-GIVING-CHOICES, ALWAYS-CHOOSE-THE-GRIND, ONE-MINUTE-KEEP-GOING, beast-mode

**Diagnosis discipline:**
fdrc, STOP-REPEATING-THESE-CAUSES, DONT-BLAME-USER-OR-ENVIRONMENT, DONT-JUDGE-DUMB, live-capture

**Fidelity to what was actually asked / actually said:**
DONT-MOVE-GOALPOST, TAKE-USER-WORDS-VERBATIM, LOAD-SKILL-FRESH

**Wall-breaking / build-the-tool:**
jesus, lightbulb, ultra-lightbulb, ultra-lightbulb-jesus, ultra-log, think

**Reverse-engineering / porting / faithful-replication method:**
dac, dac-boost, code-conversion, replication-process, wins

**Tone / output hygiene:**
CLEAN-LANGUAGE-ONLY, DONT-TALK-NEGATIVE, emojis, infographic

**Browser automation:**
chrome — undetectable, human-like Chrome automation. Ships everything it needs: the human.mjs engine
(`chrome/references/human.mjs`), the **chrome-mcp server** (`chrome/mcp/`), and the optional **TABEYE**
attach-to-an-existing-browser + tab-logging bridge (`chrome/tabeye/`, extension + collector + CDP bridge).

**Process hygiene:**
ALWAYS-USE-BACKGROUND-SHELLS, STOP-WRITING-TO-MEMORY-ALWAYS-PROGRESS-LOG-INSTEAD, log, keepalive,
setalarm, stayawake, delete, no-subagents

## Pushing it
These files are not pushed to any remote yet — that's an outward-facing step, so it's yours to do when
you're ready.
