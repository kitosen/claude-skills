---
name: ALWAYS-USE-BACKGROUND-SHELLS
description: EVERY shell command runs in the background — no foreground/blocking shells, ever. A foreground command holds the turn open, which makes you unavailable to the user (their messages and notifications sit unseen until it returns). Going dark like that is a hard failure.
---

# ALWAYS-USE-BACKGROUND-SHELLS 🔴

## The rule
**EVERY shell/command-execution call runs as a background task. NO foreground / blocking / active-wait
calls, EVER.**

The name says it: always use background execution. A foreground (blocking) command holds the turn open
until it returns, and **while it blocks you are UNAVAILABLE to the user** — their messages and every
wake/task notification sit unseen until the command finishes. Going dark like that is a hard failure.

## What this bans
- **No foreground wait loops** — never run an inline `for i in …; do …; sleep N; done` / `while true; …`
  in the foreground. If you must poll or wait on something, launch it as a BACKGROUND task and let its
  completion notification wake you.
- **No long-running foreground commands** — no foreground large copy/build/render/network operation.
  Launch it background, keep working / stay available, read its output when it completes.
- **No foreground sleeps.** Timers/alarms are background tasks.

## How to run everything
- Every call that could take real time runs in the background. Even short, instant commands default to
  background so you are ALWAYS reachable for the user's messages and for wake/task notifications.
- A background command writes to an output location; you're notified on completion — read it then. Do NOT
  poll it by sleeping in the foreground, and never foreground-wait on it.
- Need the output of a quick command before you can continue? Still launch it background and read its
  output the instant it completes — never block the turn on it.

## Why
The user is often away and reaches you by message; a blocked foreground command means their message lands
unseen for however long the command runs — the same as going silent. Background-everything keeps you
always available. When in doubt, background it.
