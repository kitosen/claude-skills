---
name: delete
description: Survey the machine for reclaimable disk space and produce a RANKED PLAN of safe-to-delete candidates — caches, build artifacts, large files, Downloads, duplicate/derived data — with size, recovery cost and risk for each. Use when the disk is filling up, when asked what can be deleted, or before any large job that needs scratch space. SAFE-tier items (regenerable/duplicate) are deleted autonomously; LIKELY/REVIEW wait for per-category approval.
---

# delete — find reclaimable space, propose a plan, delete nothing without approval

**The rule this skill exists to enforce: SAFE deletes autonomously; everything else proposes and waits.**
Deleting is irreversible and this is the user's machine — but **SAFE-tier items are regenerable/duplicate
by definition (their recovery path is named), so you may delete them autonomously without waiting for
approval.** For **LIKELY / REVIEW** you still produce a *plan* the user approves category by category —
no deleting those until they say which to take. **NEVER** is always excluded.

## 🔴 Present as a short infographic (numbers, not prose)
When you run this, load the `infographic` skill and present the space map + ranked plan as a short table
(label · number). The raw scan is the data source; the deliverable is the clean, easy-to-read summary.

## Scope — only the space the user actually asked you to free
Only ever evaluate the storage the user names (typically their main internal disk / home directory). NEVER
scan, measure, or propose deleting anything on a different mounted/external volume unless they explicitly
asked about that volume. If a task seems to need a different drive's size, that is a different job — say
so rather than quietly expanding scope.

## The risk tiers — this is the whole design
Every candidate is classified by **what it costs to get back**, not by how big it is.

| tier | meaning | examples | default |
|---|---|---|---|
| **SAFE** | regenerated automatically, or a verified duplicate | package caches, build outputs, dependency folders, derived-data caches, browser caches, trash, verified byte-identical copies | **auto-delete, no approval needed** |
| **LIKELY** | recoverable but costs time or a download | installers already applied, downloaded models/datasets re-fetchable from a URL, projects rebuildable from source | proposed, cost stated |
| **REVIEW** | possibly wanted; only the user knows | old Downloads, Desktop clutter, screenshots, media files | listed, never auto-proposed |
| **NEVER** | irreplaceable or unverifiable | anything in a repo with uncommitted changes, document originals, keys/credentials, photo library, anything unique | excluded entirely, and the exclusion is reported |

**A file is only SAFE if the recovery path is named.** "Probably fine" is not a tier.

## Hard safety rules
1. **SAFE may be deleted autonomously (no approval).** Everything in a NON-SAFE tier (LIKELY / REVIEW)
   still requires explicit approval of that specific category before deletion. NEVER is never deletable.
2. **Never touch a repo with uncommitted or unpushed work.** Check git status / unpushed commits on every
   repo you find; anything dirty or unpushed goes to NEVER, not REVIEW.
3. **Duplicates must be proven** — same size AND same hash. Never delete a "copy" on filename alone.
4. **Never touch**: anything outside the agreed scope, SSH/GPG keys, credential stores, photo/document
   libraries (originals), anything under a system or another user's area.
5. **Report what was excluded and why.** A skipped category is stated, never silently omitted — otherwise
   the plan reads as "this is everything" when it is not.
6. **Show the recovery path for every SAFE item.** If it cannot be named, the item is not SAFE.

## What it looks for
- **caches**: package-manager caches, browser caches, general app caches
- **build artifacts**: dependency folders, build/dist output, compiled caches, IDE derived data
- **tooling scratch**: old container/VM/emulator data
- **large files**: everything over a size threshold, ranked, with its category
- **duplicates**: size-then-hash matched
- **downloads**: by age, with installers called out
- **trash**: the system trash
- **logs**: rotated and stale logs
- **old project artifacts**: derived corpora, build output, model checkpoints — anything a pipeline can
  regenerate

## Output — detailed, down to the subfolder, with an equation that sums to the whole
Do **not** give a terse summary, and **never** collapse space into a lazy bucket like "everything else."
Every byte you report must be **itemised down to the subfolder** where it matters. Show a reconciliation
equation (free + each accounted category + everything else = total capacity) so any mismatch is itself a
finding.

Alongside the map, give the full **ranked plan**: for every category — **size · file count · risk tier ·
recovery path** — biggest win first, with a per-tier total, the **largest individual files**, and the
**excluded (NEVER)** items with the reason each was excluded.

**Clear the SAFE categories right away (no need to ask).** Then ask which of the LIKELY / REVIEW
categories to apply — those wait for the user's answer. NEVER is excluded entirely.

## Reporting honestly
- If a scan could not read a directory (permissions), **say so** — a silent skip understates usage.
- If the total does not reconcile with the filesystem's own report, **say that too**.
- Never present an estimate as a measurement. Sizes come from the filesystem, not from guessing.
