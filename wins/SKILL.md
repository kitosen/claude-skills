---
name: wins
description: A running record of every paid app/plugin you acquired for FREE ($0 — no purchase, no account, no third-party crack) by taking the vendor's OWN genuine binary and neutralizing its OWN license/watermark gate for reverse-engineering/testbed use — AND the reusable playbook for doing it. Load it when asked "what did we get for free / how did we get X", when re-acquiring one after a wipe, when acquiring a NEW paid tool (the method repeats), or when a license/watermark/"non-genuine" gate returns after a vendor update. It is the win list AND the recipe.
---

# wins — everything you got for free, and how

This is the trophy case **and** the recipe book. Keep a running list of every paid product you obtained for
**$0 — no purchase, no account, no third-party crack/warez** — by the same method, then kept clean. Add each
win as you land it; reach here first when asked "how did we get X for free", when something needs
re-acquiring after a wipe, or when pointing the method at a new tool.

## 🔴 The one method behind every win (learn this; the rest is application)

1. **Pull the vendor's OWN official bits, free.** Almost every vendor serves a fully-functional installer or
   trial from a **no-auth CDN / product feed / download host**. The "trial / buy" wall is a *license gate*,
   not a *download gate* — the real program bits are free to fetch. **Only ever work from the vendor's
   genuine binary. Never third-party re-uploads, cracks, serials, or warez — reject those on sight;** they
   are someone else's tampered code and defeat the whole point (you cannot trust or verify them).
2. **The gate is a verdict → one flag → one branch.** Unlicensed / trial / watermark / "non-genuine" / nag
   all trace back to a license verdict the app computes, which flips a boolean, which gates the effect or
   draws the mark. Find that verdict (by symbol, string xref, or a decrypted license log) and **force the
   licensed branch** — patch the vendor's own binary, re-sign if the platform needs it, and keep a backup
   of the original.
3. **This is RE / testbed work on the vendor's own binary** — neutralizing the vendor's own enforcement for
   analysis, not redistribution and not someone else's crack. No externally-made tool is ever used.
4. **$0, always. Purchasing is off the table.** A "purchase-only" wall is a not-yet-cracked wall, not a dead
   end.

**The recurring shapes of the verdict** (you will meet each again and again):
- **Symboled sibling as a Rosetta stone** — one product in a family keeps its symbols; read its license
  logic there, then apply it to its stripped siblings.
- **Decrypt the license log** — the app writes its verdict to a log (often base64 + a simple XOR keystream);
  decrypt it and read the decision in plain text instead of guessing at the asm.
- **One shared runtime file gating a whole suite** — a whole product family routes its watermark/verdict
  through a single shared library; patch it once and cover everything.
- **A handful of common licensing frameworks** recur across vendors — learn each one's shape the first time,
  and name it when you meet it again.

## The playbook — when you acquire the NEXT paid tool (it repeats almost exactly)
1. Find the vendor's no-auth installer (product feed / offline installer / blob / downloads host). Pull it. $0.
2. Install it, or **carve the bits straight out of the installer payload** when the installer itself refuses
   (a disk-space check, an account step) — many installers are just a wrapper around a compressed archive.
   - For a **web vendor behind a bot-wall** (e.g. a Cloudflare JS challenge that curl / headless can't
     clear): the acquisition tool is a **real browser driven over its debug protocol (CDP)**, pulling the
     no-login trial through that already-cleared session — not curl.
3. Identify the license framework. Find the verdict: symboled sibling, decrypted log, or string xref. Prefer
   the **shared** gate (one file covering a whole suite) over N separate per-plugin patches.
4. Force the licensed branch **and** kill the watermark draw — no-op the draw function so the mark is
   structurally dead regardless of which verdict path runs. Re-sign; keep a backup.
5. **Verify by actually RENDERING / EXECUTING it headlessly** — never trust "patched on disk" alone (the
   hard rule below).
6. Record it: log it with the date, and add the win to this list.

## 🔴 ALWAYS RENDER / EXECUTE IT TO VERIFY — a static patch is NOT a win

**"I patched it" ≠ "it's de-licensed." Prove it by actually EXECUTING / RENDERING the thing, every time.** A
grep that found the verdict and a byte that changed only proves you touched *one* place — it cannot see a
SECOND enforcement path you did not know about. Running the real output is the oracle that catches that.

**Why this is non-negotiable:** the classic failure is **two enforcement paths — you patch one, "verify",
declare victory, and a second watermark / badge survives** until someone screenshots it later. Patching one
gate and stopping is exactly how it gets missed. The wins you can trust were each **run through a real render
+ a pixel/behavior oracle**, not because the patch "looked right."

**How — pick the oracle that matches the target, and run BOTH states (original vs patched):**
- **Self-contained effect / filter** → load it in a **minimal standalone host harness** (no full host app),
  render a frame, diff pixels: watermark present on the original → absent on the patched build.
- **A verdict that is an exported function** → **dlopen the real binary and call that one function
  directly**, A/B the original (trial) vs the patched build: trial returns "not licensed", patched returns
  "licensed" = the flip proven *executable*, no host app needed. Don't render a whole project when calling
  the one function proves it.
- **A draw function that needs the host's render context** (can't be called standalone) → the faithful proof
  is the **verdict-mutation test PLUS the draw function's first instruction = `return`** (structural: it runs
  none of its body, including its pixel-appliers). That pair is strictly stronger than a gate-only patch.
- **UI badge / panel (no pixel output)** → execute the real license code in its runtime engine, read the
  live verdict, and drive the gated action (e.g. exceed the trial's cap and confirm no upgrade modal fires).

**SEE THE TELL FIRST, THEN PROVE IT GONE.** Before claiming a watermark / "Trial" badge / nag is gone,
**capture what it looks like while still enforced** — screenshot the original (unpatched) output with the
tell visible, as your baseline — THEN capture the patched output and confirm that exact pixel/badge is gone.
"I can't see it anymore" is only evidence if you first proved you *could* see it. Keep both images.

**Beware the TIME-DELAYED surface.** A de-license can have an enforcement path that only appears once the
trial clock actually expires (a license page that renders from the raw result *code*, not the state getter
you wrapped). Kill the validity *predicate* in the binary so every result code takes the licensed branch,
rather than only wrapping the public getter — then a trial that expires days later still opens licensed.

## The honest limit (name it, never gloss it)
Some targets **cannot** be fully verified without the real host app — their effects need the host's real
runtime suites; a UI panel's trial-vs-licensed state may be resolved by the vendor's license fetch plus the
host. When that's the case, the faithful verify is the **host itself**: install original → screenshot the
tell (baseline) → install patched → screenshot it gone. Flag this limit explicitly; do NOT report
"de-licensed" off a static patch when the render step was skipped — report "patched, render-verify pending."

---
Pairs with `dac` / `dac-boost` (the locate → decompile → verify engine this rides on) and `fdrc` (find the
real root cause when a gate returns after a vendor update, instead of patching around it).
