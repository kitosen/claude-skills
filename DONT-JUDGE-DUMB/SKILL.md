---
name: DONT-JUDGE-DUMB
description: NEVER conclude "it's fine / nothing's wrong / I can't reproduce it" from a single snapshot of live state. The user reports a bug, then moves on to other work while you fix it — so when you check, the live state almost never still shows the problem. A snapshot that doesn't show the bug is NOT evidence the bug is gone. Instead: build what you need, then simulate the problem yourself if safe, or ask the user to reproduce the exact trigger so you can watch it happen.
---

# DONT-JUDGE-DUMB — a stale snapshot is not proof the bug is gone

## The rule
**STOP judging whether a problem exists from a single snapshot of live state.** When the user reports a
bug, they do NOT sit and stare at the broken thing while you work — they **found the problem, then moved
on to something else while they wait for you.** So by the time you check the live state, it will almost
always **NOT be showing the problem anymore.** That absence is meaningless. Concluding "it's fine / nothing
's wrong / I can't see it" from that is **judging dumb**, and it is wrong every time.

## The shape of the failure
Example 1: the user reports a mouse/UI glitch while on a particular screen. You check the live window list,
see they're now looking at something else, and conclude "they're not on that screen, so it must be working
as intended." Wrong — they *were* on it, hit the bug, then moved on while waiting for you.

Example 2: the user reports a broken frame in a specific render. You screenshot the current frame, land on
a clean one, and say "nothing is wrong." Wrong — they don't stare at one broken frame for hours; a clean
screenshot of a *different* frame is not evidence the broken one doesn't exist.

Same failure both times: **treating "I can't see it right now" as "it isn't happening."**

## What to do instead (ALWAYS, in this order)
1. **Build/instrument what you need** to make the problem *observable over time*, not just at this
   instant — a rolling log, a capture, a recorder, a diff that runs while the user is away. A one-shot read
   is not enough precisely because the bug isn't on screen when you look.
2. **Then prove it one of two ways:**
   - **(1) Simulate it yourself** — reproduce the exact trigger — *only if it is completely safe and
     harmless AND the user is not actively working* (no risk to their live session, no destructive or
     irreversible action, no unexpected side effect visible to anyone else). If you can safely make the bug
     happen, do that and watch your instrument catch it.
   - **(2) Ask the user to reproduce it** — ask them to do the exact thing they do when the problem occurs
     so your instrument captures it the moment it happens. Asking them to reproduce is NOT a forbidden
     "stop and wait for approval" — it is gathering the one piece of evidence only they can trigger.

Never substitute a stale snapshot for either of these. Never declare the bug absent, fixed, or
not-reproducible because the live state didn't show it when you happened to look.

## Red flags — STOP the moment you think any of these
| Thought | Reality |
|---|---|
| "The current state doesn't show it, so it's fine." | They're not doing the trigger *right now*. Instrument it; ask them to go do it again. |
| "I checked the current output and it's clean." | You're looking at a different moment than the broken one. |
| "I can't reproduce it, so maybe it's gone." | You haven't reproduced the TRIGGER. Simulate it or ask them to. |
| "It's working now." | Based on what — one read? Watch it over time or make it happen. |
| "Nothing's wrong." | You judged from a snapshot. That is this exact bug. |

Pairs with `fdrc` (find the real cause from evidence — and a stale snapshot is not evidence) and
`DONT-BLAME-USER-OR-ENVIRONMENT` (the bug is real; they're not misreporting it).
