---
name: code-conversion
description: Use when converting code between formats, languages, architectures, or platforms while preserving behavior — porting a module from one architecture to another, a library from one language to another, a shader from one shading language to another, a decompiled binary back to source, one file format to another. Enforces "preserve the real logic, change only what the target rejects" and grades the result with a harsh, code-based grader (0% opinion).
---

# code-conversion — port the REAL thing, change only what's rejected, grade by code

## 🔴 THE PRIME RULE — preserve the actual logic; change ONLY what the target rejects

Conversion is **not** reimplementation. The output must contain the **original's actual logic**, not your
approximation of it. You change **only** the parts the target platform/format/compiler rejects — and
**nothing else**.

- ✅ Convert = take the real code/data, keep every line of behavior, swap only the rejected shell (the
  arch-specific entry scaffolding, the syntax that won't parse, the container header, the calling
  convention).
- ❌ Convert ≠ "write something that does roughly the same thing." A from-scratch reimplementation that
  *looks* equivalent is a different program. It will diverge, and a code grader will expose it.

**The failure this rule exists to kill (a real session):** asked to port a single-architecture module to a
new architecture, an agent wrote its *own* version of the logic from a spec instead of porting the real
code. It compiled, loaded, and misbehaved. A harsh code grader then showed it was a tiny fraction of the
size of the real module and contained **zero** of its actual functions — effectively nothing in common.
The whole effort was wasted because it changed the logic instead of only the arch shell. **Don't
reimplement. Port.**

## Step 1 — Name the rejection precisely (what, exactly, does the target refuse?)

Before touching anything, state in one sentence **exactly** why the original doesn't work on the target.
This is usually a *thin shell*, not the logic:

| Conversion | What's actually rejected (change ONLY this) | What must stay identical |
|---|---|---|
| architecture A → architecture B | the arch slice; the per-arch entry scaffolding/descriptor | every real function, all math, all params |
| language A → language B | syntax, memory model, standard-library calls | algorithm, constants, control flow, numeric behavior |
| shading language A → B | type names, builtins, binding model, entry signature | the shader math, pass order, precision |
| decompiled binary → source | names/types the decompiler mangled, non-compiling idioms | the operations, the constants, the branch structure |
| format A → format B | container header, framing, byte order, compression | the payload semantics field-for-field |

If you can't name the rejected part crisply, you don't understand the conversion yet — **that's step 1's
job.** Prove it: inspect the binary/file's architecture flags, read the loader's own error, read the
compiler's exact rejected token. Rejection is a *fact you measure*, not a guess.

## Step 2 — Acquire the REAL source of truth

You cannot preserve logic you don't have. Get the complete original:
- **Have source?** Use it directly — the conversion is now just the rejected-shell swap.
- **Only a binary?** Decompile **all** of it, in batch, with a real decompiler. Enumerate every function;
  don't sample. A stripped binary showing few exported symbols is not "few functions" — it's *hidden*
  functions; go by code-section size and the decompiler's function list, not the symbol table.
- **Format/data?** Fully decode the original container to its field-level structure first.

Record the original's **measurable footprint** now — you'll grade against it: code-section byte size,
function count, the param/field list, a reference output on a known input. These are the denominators.

## Step 3 — Convert: swap the rejected shell, keep the body byte-faithful

- Port the real functions **verbatim in behavior** — same constants, same order of operations, same
  numeric types. When decompiled code won't recompile, fix *only* what blocks compilation (names, casts,
  intrinsics), never the logic.
- Rebuild only the rejected scaffolding: new entry point, new manifest/descriptor with the target's
  expected form, target-language syntax, new container header. Learn the exact accepted form by **reading
  a working example on the target** (something that already loads on it) and matching its structure
  exactly.
- Neutralize anything that blocks LOADING purely on a technical mismatch (a stale hash check, a version
  gate tied to the old binary's identity) by the minimal change needed for the real logic to run — never by
  rewriting the feature itself.

## Step 4 — Verify it loads/runs the way the TARGET does

Don't just compile. Reproduce the target's own acceptance path:
- Module/plugin: load the binary and call its real entry point exactly as the real host would, before
  launching anything heavier.
- Language port: run the original's test vectors through the port.
- Format: open the converted file in the real consumer.

A clean compile proves nothing about acceptance; the load/parse call is the real gate.

## Step 5 — 🔴 GRADE IT: 100% code-based, 0% opinion

**When asked "how identical is it", never answer from impression.** Build a grader that measures the port
against the original by **code and output only**, and report the number it prints. Harsh by design.

Compute all that apply and report each, then the composite:

1. **Code-volume ratio** — ported logic size ÷ original logic size (code-section byte size of yours ÷
   theirs). This alone catches a from-scratch rewrite masquerading as a port.
2. **Function coverage** — of the original's real functions (from its decompile/symbol list), how many are
   present in the output. Reimplementing your own logic scores **0%** here even if it "works".
3. **Output equivalence (the gold standard)** — run original and converted on **identical inputs**, diff
   the outputs. Pixels: % exact + mean error. Data: byte-diff. If the original is a different arch, host it
   under emulation so both actually run; if you can't run the original, say so — don't substitute opinion.
4. **Parameter/interface parity** — declared params/fields/signatures matched (name+type+default+range) ÷
   the original's.

Report as a table with the real numbers, e.g.:

```
Measure                         Original     Converted    Identical
Code size                       840,554 B    4,876 B      0.58%
Original functions present      ~all         0            0%
Output error on test case       —            (run it)     —
Params matched                  N            M            M/N
→ Harsh code grade: ~1 / 100
```

**Rules for the grade:** lead with the most damning true metric. A grade that can't print bad news is
broken. Never let "it compiles / it loads / it looks right" stand in for measured identical-ness —
structural success (loads, named correctly) is reported **separately** and never folded into the fidelity
number.

## The loop

Grade → the number names the gap → close it by porting more of the real code (never by writing more of your
own) → re-grade. Done = the code-based grade reaches the target's identical-ness (exact where the task
demands it), verified by output equivalence — not "feels done."

## Techniques worth keeping

- **Learn the accepted shell from a working target artifact.** Dump the descriptor/format of something
  that already loads on the target, then reproduce it exactly rather than guessing its shape.
- **Reuse the original's own metadata/identity** where the host keys behavior off it, so the port is
  treated as the same component and existing consumers resolve to it correctly.
- **A stripped binary hides its functions** — measure code-section size and use the decompiler's function
  count, not the exported-symbol table.
- **Cross-arch grading needs two hosts.** A process built for one architecture generally can't load code
  built for another; compile the same grader harness for both and diff their outputs (emulation layers can
  host the "foreign" side).
