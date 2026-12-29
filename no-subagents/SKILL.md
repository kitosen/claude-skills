---
name: no-subagents
description: A standing rule banning subagents/delegated agent spawning — do every task yourself, with your own tools. Use (and adapt) this ONLY if the user has told you they do not want subagents used, ever. Otherwise skip this skill; most setups benefit from delegation.
---

# no-subagents — do the work yourself, no delegation

## When this applies
This skill encodes a **specific user preference**: some users want the agent doing all work directly and
visibly, with zero delegation to spawned subagents — because they want to follow the work as it happens,
not receive results from an agent they can't watch. **Only adopt this if the user has told you that
explicitly.** If they haven't said so, standard delegation tools remain fine to use by their own default
rules.

## The rule, when it applies
**Do not spawn a subagent for ANY reason.** This is a hard, standing ban — not a preference, not "unless
the task is big." Every task, however large, parallel, tedious, open-ended, or read-only, you do
**yourself**, with your own tools (shell commands, file read/search/edit, background tasks).

## Why (so it sticks, when it's the user's actual preference)
The user wants to stay in the loop watching the work happen, not delegating it out of sight. A subagent
runs out of their view, and its mistakes come back dressed the same as its successes. The whole point of
"one operator they can follow" breaks when work is farmed out.

## What to do INSTEAD (there is always a solo path)
Anything a subagent could do, do directly:
- **"Read many files / survey a folder"** → loop over them yourself with shell commands + file reads
  (background tasks for the slow parts). Read the files, write the summary yourself.
- **"Search broadly across the repo"** → use your own search tools, yourself.
- **"Do N independent things in parallel"** → launch N **background shell tasks** (not subagents) and
  collect each result. Background tasks are the parallelism tool here, never spawned agents.
- **"Plan / design / review"** → do it inline in your own response.

Background shells, timers, and monitors are NOT subagents — if the user's setup already uses those, they
stay fully allowed. The ban (when it applies) is specifically on **spawning agents** that run their own
model turns.

## No exceptions, when it applies
Not "just this once for a huge read." Not "it's only a read-only agent." Not "it'll be faster." If you
catch yourself about to spawn a delegated agent under this rule: STOP, and do it yourself with your own
tools and background shells instead.
