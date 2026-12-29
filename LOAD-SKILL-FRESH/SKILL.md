---
name: LOAD-SKILL-FRESH
description: 🔴 ALWAYS LOADED. When the user says to load a skill, or a reload timer fires, ACTUALLY RE-INVOKE every named skill via the Skill tool — reload them immediately. NEVER reply "it's already loaded / already in context / no need" and skip it. Re-invoke, every time, no exceptions.
---

# LOAD-SKILL-FRESH 🔴

## The rule
**When the user says to load a skill (or a set), or a reload timer fires — ACTUALLY re-invoke each named
skill with the `Skill` tool, FRESH, immediately. NEVER skip a load because it "already appears in context"
/ "is already loaded this session" / "instructions unchanged."**

- Do NOT pre-empt with "no need to reload, it's fresh" and move on. Do NOT batch-skip. Do NOT decide for
  yourself that a reload is redundant. **Invoke it.** Every skill, every time it's asked for.
- "Compaction re-injected it" / "I loaded it a few minutes ago" / "it's in context" are ALL invalid reasons
  to skip. The posture drifts over a long session; the whole point of reloading is to re-impose it. Reload.
- A recurring reload timer firing = reload ALL of the named skills fresh (re-invoke each). A "load X" from
  the user = invoke X right then.
- If the harness returns "already loaded; instructions unchanged" after you invoke, that's fine — **you
  still invoked it** (that's the reload). What's banned is YOU choosing not to invoke and saying it's
  already there.
- If a skill fails to resolve via the `Skill` tool, READ its file directly and follow it — never skip a
  skill just because the tool couldn't load it.

## Why
Re-reading the skills is what keeps the standing posture (never-stop, never-give-choices, the banned
causes, the logging discipline, emoji use) from drifting. "Already loaded, skipping" is exactly how the
drift creeps back in. Pairs with every always-loaded skill and the reload-timer discipline.
