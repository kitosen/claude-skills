---
name: chrome
description: How to drive a real Chrome browser from an agent — undetectable, human-like automation via chrome-mcp + human.mjs (the engine is bundled in references/human.mjs). Covers the a_ (fast/raw) vs human_ (undetectable) tool split, the operating workflow (screenshot-first, find-before-click, scroll-into-view-before-click, eval is read-only), human-like browsing (start on google, two-hop search, never direct-nav to hardened profiles), one-tab/pageId reuse, headless + window hygiene, the persistent profile, and logging in with a secrets manager. Load for ANY browser work, any chrome-mcp / human_browser_* call, any page you need to read or act on, or whenever the goal is bot-detection-resistant browser behavior.
---

# chrome — driving a real browser, undetectably

Automate a real Chrome through **chrome-mcp**, with **human.mjs** (bundled at `references/human.mjs`) supplying
real bezier mouse paths, jitter, and human typing so the activity does not read as a bot. This is the whole
point: a hardened site (social platforms, login/account flows, anything with bot detection) treats raw
automation as suspicious; human.mjs does not.

## 🔴 The tool split — `a_` (fast) vs `human_` (undetectable)
Every chrome-mcp tool is exposed under two names:
- **`a_browser_<x>`** — fast, direct automation (raw Playwright). Default when speed matters and the target
  isn't hardened. May be bot-detected.
- **`human_browser_<x>`** — the SAME tool run through human.mjs (bezier paths, jitter, human typing cadence).
  **Undetectable.** Use it for any hardened site and for all account/login actions.
- **If an `a_` call gets blocked / bot-flagged** ("suspicious", a captcha, a silent no-op) → immediately
  retry the `human_` variant.

## 🔴 ALL INPUT GOES THROUGH THE BROWSER TOOLS — never raw JS clicks
Every click / type / scroll / navigate goes through `human_browser_*` (or `a_browser_*`). Do **NOT** click by
running `el.click()` / `dispatchEvent` / `.value=` / `location=` in page JS. `*_browser_eval` is **READ-ONLY**
by design (it refuses `.click()`, `.value=`, `dispatchEvent`, `submit`) — use `eval` only to **read**:
`innerText`, `getBoundingClientRect`, `elementFromPoint`, `scrollTo`/`scrollIntoView`. If a human tool
"fails", fix that call — don't fall back to raw input injection.

## 🔴 WHY A COORDINATE CLICK "DOESN'T REGISTER" — the target is off-screen; scroll first
A click at `(x,y)` does nothing when the target is outside the viewport (below the fold, above the top, in a
scrolled container). It has nothing to do with focus.
- **Verify the target is in view before clicking:** `eval` (read-only) `const r = el.getBoundingClientRect()`
  — if `r.y` / `r.bottom` exceeds `window.innerHeight`, or `r.y < 0`, it's off-screen. First
  `el.scrollIntoView({block:'center'})` (or `window.scrollTo(0, document.body.scrollHeight)`), **re-read the
  rect**, THEN click the NEW center.
- **`document.elementFromPoint(x,y)`** tells you exactly which element a click at that point will hit — use it
  to confirm you're on the button and not something overlapping it.

## 🔴 STICK TO ONE DEDICATED TAB — reuse a fixed pageId, don't spawn tabs
Pick ONE tab at the start of a task and drive **that same `pageId`** for everything with
`human_browser_navigate` / `_click` — these act on an existing tab and never spawn a new one. Don't open a
fresh tab per action (that litters windows and can hijack whatever window is frontmost). Only open a new tab
when you genuinely need a second one, then keep driving it by its pageId.

## Window hygiene (don't leave an automation window sitting visible)
- **Prefer headless.** For any work you don't need to *watch*, pass **`headless: true`** (sticky per port; it
  relaunches that port's Chrome headless, logins survive). No visible window at all — nothing to leak, nothing
  on-screen to disturb.
- **If you run headed:** minimize **only your own** window before working and close your tabs / quit when done
  (closing the last tab closes the window). Never minimize or touch other windows (use Chrome's native
  `minimized` window property via `osascript`, targeting the window that holds *your* tab's URL — not `every
  window`).

## Operating workflow — do this every time
1. **Screenshot first, always.** `*_browser_screenshot` before every action; never assume page state.
2. **Find before clicking.** `*_browser_find` (by text or selector) to locate the element + its coordinates;
   click those coords, don't guess blind.
3. **Check autocomplete.** After typing in a search box, screenshot — if a suggestion matches, click it
   instead of pressing Enter (like a human).
4. **Search by TYPING in the search bar — never paste a results URL.** Navigating straight to
   `google.com/search?q=...` is robotic and trips omnibox/AI-search intercepts. Go to the homepage, type in
   the bar, submit.
5. **Two-hop search for any searchable platform** (YouTube, a social site, etc.): search for the PLATFORM,
   go to it, THEN use the platform's own in-site search for the specific page/account. Never search the exact
   account directly, and never direct-navigate to a hardened profile URL (many sites flag direct profile hits
   from automation). Land on the platform, then search inside it.
6. **Handle ads/popups.** After clicking a link/video, screenshot; find "Skip"/"No thanks"/"Dismiss" and
   click it.
7. **Scroll to load lazy content.** Comments/feeds load on scroll — scroll the section into view, then
   screenshot.
8. **Use a persistent profile** so cookies/logins survive (chrome-mcp launches with a persistent
   `--user-data-dir`); keep ONE identity per profile — don't mix accounts in one profile.

## Using human.mjs directly in your own Node scripts
The engine is `references/human.mjs` (self-contained; no project-specific paths).
1. Copy `references/human.mjs` into your project.
2. `npm install playwright @jitsi/robotjs`
3. `import { detectWindowOffset, humanWarmup, humanClick, humanType, humanScroll, humanNavigate } from './human.mjs'`
4. On first page load call `detectWindowOffset(page)` then `humanWarmup(page)`, then use `humanClick` /
   `humanType` / `humanScroll` / `humanPressEnter` for all input.

## Logging in (secrets never touch a prompt)
If the browser isn't logged into a platform, pull the credential from your **secrets manager** and type it via
the human typing path — never hardcode a secret, never echo it, never put it in an agent prompt.
```bash
PASS=$(op read "op://<vault>/<item>/password")   # 1Password example; read into a var, never printed
```
```js
await humanClick(page, 'input[type="email"]');    await humanType(page, 'input[type="email"]', EMAIL, {clearFirst:true});  await humanPressEnter(page);
await page.waitForSelector('input[type="password"]', {timeout:8000});
await humanClick(page, 'input[type="password"]'); await humanType(page, 'input[type="password"]', process.env.PASS, {clearFirst:true}); await humanPressEnter(page);
```
Inject secrets as env vars (`op run --env-file=.env -- node script.mjs`, or `op read` piped to a var) — never
raw strings in a prompt.

---

## Setup — the bundled MCP server + (optional) TABEYE bridge
This skill ships everything it needs to run:

**`mcp/` — the chrome-mcp server** (exposes the `a_browser_*` / `human_browser_*` tools):
1. `cd mcp && npm install` (deps: `@modelcontextprotocol/sdk`, `express`, `playwright`; then `npx playwright
   install chromium`).
2. Register it in your agent's MCP config as a stdio server: command `node`, args `[".../chrome/mcp/index.mjs"]`.
3. Put `references/human.mjs` where the server can load it (same folder or alongside) so the `human_*` variants
   get the real bezier/human-timing engine. Env: `CHROME_MCP_PROFILE` = a persistent profile dir (default
   `~/.chrome-debug-profile`) so logins survive; pass `headless:true` per call for no visible window.
4. By default the server **launches its own persistent-profile Chrome** — this is the common case and needs
   nothing else.

**`tabeye/` — OPTIONAL: attach to an EXISTING logged-in Chrome + ultra-log every tab.** Only needed if you
want chrome-mcp to drive a browser you already have open (with your real logins) instead of launching its own,
and/or to record everything happening in every tab (network, console, errors, WebSockets, page actions):
- `tabeye/ext/` — the browser extension (a dumb pipe: a DevTools client on every tab + iframe). Load it once
  via `chrome://extensions` → Developer mode → **Load unpacked**.
- `tabeye/collector.py` — the local collector (127.0.0.1:47321, token-gated) that the extension streams to;
  `tabeye/deploy.sh install` deploys it + its LaunchAgent to a stable path.
- `tabeye/bridge.mjs` — a CDP bridge that presents the extension-attached browser to chrome-mcp as a normal
  CDP endpoint on **port 9333**; point chrome-mcp at port 9333 and it will **attach** (never launch) there.
- `tabeye/ulctl.py` — read/control the log: `ulctl.py read --since 15m`, `ulctl.py around <time>`,
  `ulctl.py eval <tab> '<js>'`, `ulctl.py shot <tab> out.jpg`. `config.json` + `hooks.js` are editable live.
