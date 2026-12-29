---
name: infographic
description: How to make a plain-text ASCII chart inside ONE fenced code block, written right in the chat reply — short real tables, label·number rows, tree indents, rules. NEVER an image/HTML file. Load when asked for an infographic, a breakdown/timeline/chart, or any visual summary of numbers — but only when there is actually something to visualize.
---

# infographic 📊

## WHEN — only what can be visualized, not everything
**Use an infographic only when there is something to VISUALIZE:** numbers, a table, a comparison, a
before/after, where-the-time/space-went, two things that disagree. If it has rows + values, it's a table.
- **Plain explanations stay as NORMAL chat prose** — a writeup, the problem you're raising, how something
  works, the cause-in-words. Do NOT wrap an explanatory text block in box-drawing and call it an
  infographic.
- So: NOT every status update. Only the ones whose point is a set of numbers or a comparison. When the
  answer is really just a paragraph, write the paragraph.

## NO BLOCK BARS — NUMBERS DO THE JOB
**Do NOT draw bars** — no solid-block characters, no proportional bar columns, no "1 block = 2 min" scale
lines. Each row is just **label · number** (plus a short plain-word note / callout). Use boxes, rules,
tree lines, arrows, and spacing for structure — never block characters for magnitude.

**The ONE exception — PERCENTAGES OF A WHOLE.** When the rows are shares of one total (e.g. "where the 5
hours went," disk usage split), a bar IS allowed — but it must be **color-schemed** using colored emoji
squares (🟥 🟧 🟨 🟩 🟦 🟪 🟫), one color per part, each square = a fixed share stated on the line, with the
% number still printed beside it. Example:
```
  stage A   🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥   72%
  stage B   🟧🟧🟧                          14%
  stage C   🟨🟨🟨                          14%
            1 square = 5%
```
If color isn't possible in the output, drop the bar and just print the numbers. Anything that is NOT a
share of a whole (speeds, durations, sizes on their own) → numbers only, never a bar.

## SHORT + REAL TABLES, NOT LONG BOXED-LINE ART
- **Default to a real aligned TABLE** — pipe columns (`| label | value |` with a `|---|---|` separator),
  so it reads as an actual table, not ASCII box-drawing. Columns line up; values right-of-label.
- **SHORT.** A few rows. No giant multi-section boxed layouts, no title banners wrapping text awkwardly,
  no rules everywhere. One small title line + one table + (optional) one plain-English line.
- **Easy spacing:** one space of padding in cells, blank line above/below the table. Don't cram, don't
  sprawl.

Example (the good, short form):
```
  SYNC CHECK → matched ✅

  | item          | result              |
  |---------------|---------------------|
  | source count  | 68                  |
  | dest count    | 68  (perfect match) |
  | removed       | 31                  |
  | added         | 34                  |
```

## What "infographic" means here
**A text chart in ONE fenced code block, typed straight into the chat reply.** Made only of characters:
rules, tree lines, arrows, aligned columns of times / sizes / counts.

**NEVER:** an image, an HTML file, a published document/artifact, a separate file. A plain code block with
dashes, pipes, and underscores — nothing fancier.
