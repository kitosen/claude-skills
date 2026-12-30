// chrome-mcp/index.mjs
// MCP stdio server that connects to Chrome via CDP with human-like ghost cursor

import express from 'express'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { chromium } from 'playwright'
import fs from 'fs'
import {
  humanClick, humanType, humanCompose, humanScroll, humanIdle, humanMove,
  humanNavigate, humanGoBack, humanGlance, humanDrift, humanWarmup,
  humanBrowseFeed, humanViewProfile, humanPreSend, humanBetweenMessages,
  humanHesitate, humanCuriousHover, humanReadPage, humanReadText,
  humanGetDistracted, humanPace, humanPressEnter, humanShortcut,
  humanTabToNext, humanResetSession, detectWindowOffset,
} from '../human.mjs'

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
// Port + profile are env-configurable so multiple CLIs can each drive their OWN Chrome
// instance (one Chrome per CLI — fixes the shared-browser contention when many subagents
// scrape in parallel). Defaults preserve the original single-Chrome setup.
//   CHROME_MCP_PORT     — remote-debugging port for this CLI's Chrome (default 9222)
//   CHROME_MCP_PROFILE  — persistent profile dir for this CLI's Chrome (default ~/.chrome-debug-profile)
// Each distinct port MUST use a distinct profile dir (Chrome locks a profile to one process).
// MULTI-INSTANCE: each tool call can target a Chrome instance by `port`, so different
// subagents drive their OWN browser (own port + own profile dir) with zero contention
//. DEFAULT_PORT/BASE_PROFILE keep the original single-Chrome default.
const DEFAULT_PORT = Number(process.env.CHROME_MCP_PORT) || 9222
const BASE_PROFILE = process.env.CHROME_MCP_PROFILE || `${process.env.HOME}/.chrome-debug-profile`
// port 9222 → BASE_PROFILE; any other port → BASE_PROFILE-<port> (its own logged-in copy).
function profileForPort(port) { return port === DEFAULT_PORT ? BASE_PROFILE : `${BASE_PROFILE}-${port}` }
// HEADLESS TOGGLE: every tool takes an optional `headless` boolean, and
// CHROME_MCP_HEADLESS=1 makes headless the default for this server. Headless is a LAUNCH-time
// property, so it is sticky per port: the first call that launches a port's Chrome fixes its
// mode. Passing `headless` that DIFFERS from the mode currently running on that port quits
// that Chrome and relaunches it in the requested mode (same profile, so logins survive).
const HEADLESS_DEFAULT = /^(1|true|yes|on)$/i.test(process.env.CHROME_MCP_HEADLESS || '')
const headlessByPort = new Map() // port -> boolean: mode the Chrome on that port is running in
const HEADLESS_VIEWPORT = { width: 1440, height: 900 }
function truthy(v) {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') return /^(1|true|yes|on)$/i.test(v.trim())
  return false
}
// What mode is the Chrome on this port ACTUALLY in? true/false, or null if nothing is listening.
async function probeHeadless(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })
    const j = await res.json()
    return /headless/i.test(j['User-Agent'] || '')
  } catch { return null }
}
// Quit the Chrome owning this port so it can be relaunched in the other mode.
async function quitChromeOnPort(port) {
  try { const b = await chromium.connectOverCDP(`http://localhost:${port}`); await b.close() } catch {}
  try {
    const { execSync } = await import('child_process')
    execSync(`PIDS=$(lsof -ti tcp:${port} -sTCP:LISTEN); [ -n "$PIDS" ] && kill $PIDS || true`, { shell: '/bin/sh', stdio: 'ignore' })
  } catch {}
  await resetContext(port)
  headlessByPort.delete(port)
  for (let i = 0; i < 24; i++) {                       // wait for the port to go quiet
    if ((await probeHeadless(port)) === null) break
    await new Promise(r => setTimeout(r, 250))
  }
}
// Screen Time unblock: ONLY the port-9222 automation Chrome runs from a
// re-signed copy whose bundle id is an always-allowed app (com.apple.facetime), so it's exempt
// from Screen Time downtime. Normal Chrome (com.google.Chrome) and every OTHER port stay on the
// stock — and blocked. Falls back to stock Chrome if the copy is missing.
const CHROME_UNBLOCKED_9222 = `${process.env.HOME}/Applications/Unblocked/9222.app/Contents/MacOS/Google Chrome`
function chromePathForPort(port) {
  if (port === DEFAULT_PORT) { try { if (fs.existsSync(CHROME_UNBLOCKED_9222)) return CHROME_UNBLOCKED_9222 } catch {} }
  return CHROME_PATH
}

// 🔴 ONE-TAB RULE: when the MAIN agent drives a Chrome instance,
// WORK IN ONE TAB — reuse a single tab id per port (call browser_get_tabs, reuse the
// existing tab, navigate it, pass that pageId to every action) instead of opening a NEW
// tab for each step. Spawning a fresh tab per action proliferates tabs and loses context.
// Only open additional tabs for genuine parallelism (separate subagents, each on its OWN port).
const ctxByPort = new Map()     // port -> BrowserContext
const activeByPort = new Map()  // port -> active Page for that context

async function resetContext(port = DEFAULT_PORT) {
  ctxByPort.delete(port)
  activeByPort.delete(port)
}

// ─── Multi-tab page registry (page-keyed access for parallel subagents) ───────
// Each tab gets a stable id ("tab1", "tab2", …). Subagents open their own tab via
// browser_open_tab and pass its pageId to every tool, so multiple agents drive
// separate tabs concurrently (all sharing the one logged-in context). With OS-cursor
// mirroring removed, background tabs act fine without owning the foreground.
let pageCounter = 0
const pageIdMap = new WeakMap()   // Page -> id
const idToPage = new Map()        // id  -> Page

function registerPage(p) {
  if (pageIdMap.has(p)) return pageIdMap.get(p)
  const id = `tab${++pageCounter}`
  pageIdMap.set(p, id)
  idToPage.set(id, p)
  p.on('close', () => idToPage.delete(id))
  return id
}
function pageIdOf(p) { return pageIdMap.get(p) || registerPage(p) }

async function ensureContext(port = DEFAULT_PORT, headless = undefined) {
  // Requested mode: explicit arg > mode this port is already running in > server default.
  const want = headless === undefined
    ? (headlessByPort.has(port) ? headlessByPort.get(port) : HEADLESS_DEFAULT)
    : !!headless

  // If we have a live context for this port IN THE REQUESTED MODE, reuse it.
  let context = ctxByPort.get(port)
  if (context) {
    try {
      context.pages() // throws if context is dead
      if (headlessByPort.get(port) === want) return context
      process.stderr.write(`[chrome-mcp] port ${port}: switching to ${want ? 'headless' : 'headed'} — relaunching Chrome\n`)
      await quitChromeOnPort(port)
      context = null
    } catch {
      await resetContext(port)
      context = null
    }
  }

  if (!context) {
    // A Chrome already on this port but in the WRONG mode gets quit so we can relaunch it.
    const running = await probeHeadless(port)
    if (running !== null && running !== want) {
      process.stderr.write(`[chrome-mcp] port ${port}: running ${running ? 'headless' : 'headed'}, want ${want ? 'headless' : 'headed'} — relaunching\n`)
      await quitChromeOnPort(port)
    }
    // Try to connect to an already-running Chrome on this port first.
    // This lets multiple VS Code windows share one Chrome instance (same port).
    try {
      const browser = await chromium.connectOverCDP(`http://localhost:${port}`)
      const contexts = browser.contexts()
      if (contexts.length) {
        context = contexts[0]
        context.on('close', () => resetContext(port))
        headlessByPort.set(port, (await probeHeadless(port)) ?? want)
        process.stderr.write(`[chrome-mcp] Connected to existing Chrome on port ${port} (${headlessByPort.get(port) ? 'headless' : 'headed'})\n`)
      } else {
        await browser.close()
      }
    } catch {
      // No existing Chrome — launch fresh
    }
  }

  // port 9333 is the TABEYE bridge into an EXISTING logged-in Chrome. chrome-mcp must ONLY ATTACH there -
  // never launch its own standard Chrome on it.
  if (!context && Number(port) === 9333) throw new Error('port 9333 is the TABEYE bridge: attach only, never launch Chrome (bridge down? check com.local.pagebridge / curl 127.0.0.1:9333/health)')
  if (!context) {
    try {
      // Side-load your existing Chrome-profile extensions so they
      // ACTUALLY run in the automation Chrome. Synced/copied extensions stay disabled
      // under CDP/automation, so we load them unpacked via --load-extension.
      const fsx = await import('fs')
      const realExtRoot = `${process.env.HOME}/Library/Application Support/Google/Chrome/Default/Extensions`
      const loadExtDirs = []
      try {
        for (const id of fsx.readdirSync(realExtRoot)) {
          const idDir = `${realExtRoot}/${id}`
          if (!fsx.statSync(idDir).isDirectory()) continue
          const vers = fsx.readdirSync(idDir).filter(v => fsx.existsSync(`${idDir}/${v}/manifest.json`))
          if (vers.length) loadExtDirs.push(`${idDir}/${vers.sort().pop()}`)
        }
      } catch (e) { process.stderr.write(`[chrome-mcp] ext scan failed: ${e.message}\n`) }
      const launchArgs = [
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
        `--remote-debugging-port=${port}`,
        '--test-type',
        // 🔴 MEMORY-SAVER FLAGS — 16GB Mac mini kernel-panicked twice from
        // Chrome Helper (renderer/GPU) processes stacking in RAM until swap exhausted. Cap each
        // instance's footprint so parallel browser agents can't thrash the machine:
        '--renderer-process-limit=4',          // hard cap on renderer processes per instance
        '--process-per-site',                  // same-site tabs share ONE renderer (fewer helpers)
        '--js-flags=--max-old-space-size=512', // cap V8 heap per renderer (~0.5GB)
        '--disable-dev-shm-usage',             // don't balloon /dev/shm
        '--disable-background-networking',
        // OptimizationGuide* stops Chrome re-downloading the ~4GB on-device AI model into the profile
        '--disable-features=BackForwardCache,Translate,OptimizationGuideOnDeviceModel,OptimizationGuideModelDownloading,TextSafetyClassifier,OptimizationHints',
        '--optimization-guide-ondevice-model-execution-override=disabled',
      ]
      if (want) launchArgs.push(`--window-size=${HEADLESS_VIEWPORT.width},${HEADLESS_VIEWPORT.height}`)
      if (loadExtDirs.length) {
        launchArgs.push(`--load-extension=${loadExtDirs.join(',')}`)
        process.stderr.write(`[chrome-mcp] side-loading ${loadExtDirs.length} extensions\n`)
      }
      context = await chromium.launchPersistentContext(profileForPort(port), {
        executablePath: chromePathForPort(port),
        headless: want,
        args: launchArgs,
        // Don't let Playwright force-disable extensions — load the profile's extensions
        // + bookmarks just like a normal Chrome.
        ignoreDefaultArgs: ['--enable-automation', '--no-sandbox', '--disable-extensions', '--disable-component-extensions-with-background-pages'],
        chromiumSandbox: true,
        // Headed follows the real window; headless has no window, so give it a real viewport.
        viewport: want ? { ...HEADLESS_VIEWPORT } : null,
      })
      context.on('close', () => resetContext(port))
      headlessByPort.set(port, want)
      process.stderr.write(`[chrome-mcp] Launched fresh Chrome on port ${port} (${want ? 'headless' : 'headed'}, profile ${profileForPort(port)})\n`)
    } catch (err) {
      await resetContext(port)
      throw new Error(`Failed to launch Chrome on port ${port}: ${err.message}`)
    }
  }

  // Register existing pages + auto-register any future ones (attach once).
  if (!context._pageListenerAttached) {
    context._pageListenerAttached = true
    context.on('page', registerPage)
  }
  context.pages().forEach(registerPage)
  ctxByPort.set(port, context)
  return context
}

async function getPage(pageId, port = DEFAULT_PORT, headless = undefined) {
  const context = await ensureContext(port, headless)

  // Page-keyed access: route to a specific tab opened with browser_open_tab.
  if (pageId) {
    const p = idToPage.get(pageId)
    if (!p || p.isClosed()) {
      throw new Error(`No open tab with id "${pageId}". Open one with browser_open_tab, or omit pageId to use the active tab.`)
    }
    return p
  }

  let pages = context.pages()
  if (!pages.length) {
    const p = await context.newPage()
    pages = [p]
  }

  const activePage = pages[pages.length - 1]
  activeByPort.set(port, activePage)
  registerPage(activePage)

  await detectWindowOffset(activePage).catch(() => {})

  if (!context._humanWarmedUp) {
    context._humanWarmedUp = true
    await humanWarmup(activePage).catch(() => {})
  }

  return activePage
}

// SPEED: 2x faster (same movements, halved timing) — the user, 2026-06-15
const SPEED = 0.5
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms * SPEED))
}

function randomBetween(min, max) {
  return Math.random() * (max - min) + min
}

function errorResult(message) {
  return {
    isError: true,
    content: [{ type: 'text', text: `Error: ${message}` }],
  }
}

// ─── Tool definitions ───────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'browser_screenshot',
    description: 'Take a screenshot of the active Chrome tab. Returns the image. Pass fullPage:true to capture the entire scrollable page (good for reviewing a whole mockup at a device size).',
    inputSchema: {
      type: 'object',
      properties: {
        fullPage: { type: 'boolean', description: 'Capture the full scrollable page instead of just the viewport (default false)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_set_viewport',
    description: 'Emulate a device viewport — size, device-pixel-ratio, and mobile/touch — via Chrome DevTools (CDP Emulation), WITHOUT resizing the real window. This is how you view the page from a custom device perspective (iPhone, iPad, custom width). Use a preset ("iphone", "ipad", "desktop") or pass explicit width/height. After setting, call browser_screenshot (optionally fullPage:true) to see the page at that device size. Pass {reset:true} to clear emulation and return to the real window size. Ideal for thoroughly checking mobile/responsive layout of a mockup.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['iphone', 'ipad', 'desktop', 'desktopfull'], description: 'Device preset: iphone (390x844 @3x, mobile), ipad (820x1180 @2x, mobile), desktop (1280x900 @1x), desktopfull (1920x1080 @1x — full-screen desktop)' },
        width: { type: 'number', description: 'CSS viewport width (overrides preset)' },
        height: { type: 'number', description: 'CSS viewport height (overrides preset)' },
        deviceScaleFactor: { type: 'number', description: 'Device pixel ratio (default 2)' },
        mobile: { type: 'boolean', description: 'Emulate mobile: touch events + mobile UA (default from preset)' },
        reset: { type: 'boolean', description: 'Clear all emulation and return to the real window size' },
      },
      required: [],
    },
  },
  {
    name: 'browser_navigate',
    description: 'Navigate the browser to a URL. SEARCH RULE: to search (Google, find a business, etc.) do NOT navigate to a direct results URL like google.com/search?q=... — it triggers omnibox/contextual-tasks redirects. Instead: if the current page has a search bar, click it and type the query there; if not, navigate to https://www.google.com (homepage only), then click its search bar, type, and submit. Reserve this tool for going to a known destination URL (homepage, your own site), not for performing searches.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to navigate to' },
      },
      required: ['url'],
    },
  },
  {
    name: 'browser_get_url',
    description: 'Get the current page URL and title.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'browser_open_tab',
    description: 'Open a NEW browser tab (in the same logged-in context) and return its pageId (e.g. "tab3"). Pass that pageId to any other tool to drive THIS tab specifically — this is how multiple subagents work in parallel, each on its own tab, without hijacking each other. Optionally provide a url to navigate the new tab to immediately.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Optional URL to open in the new tab (homepage/known destination only — not a search-results URL)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_close_tab',
    description: 'Close a tab by its pageId (from browser_open_tab / browser_get_tabs). Frees the tab when a subagent is done with it.',
    inputSchema: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: 'The pageId of the tab to close' },
      },
      required: ['pageId'],
    },
  },
  {
    name: 'browser_get_tabs',
    description: 'List all open browser tabs with their pageId, URL, title, and whether each is the active tab. Use the pageId to target a specific tab from any tool.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'browser_switch_tab',
    description: 'Make a tab the active/foreground tab. Identify it by pageId (preferred) or 0-based index. Most tools no longer need this — pass pageId directly to the tool instead — but use this when you want a specific tab brought to the front.',
    inputSchema: {
      type: 'object',
      properties: {
        pageId: { type: 'string', description: 'The pageId of the tab to activate (preferred)' },
        index: { type: 'number', description: 'Tab index (0-based) — used if pageId is omitted' },
      },
      required: [],
    },
  },
  {
    name: 'browser_click',
    description: 'Click on an element (CSS selector or x/y coordinates) in a human-like way.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to click' },
        x: { type: 'number', description: 'X coordinate to click' },
        y: { type: 'number', description: 'Y coordinate to click' },
        description: { type: 'string', description: 'Description for logging (optional)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_type',
    description: 'Type text into an element with human-like timing and occasional typos.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector of the input element' },
        text: { type: 'string', description: 'Text to type' },
        clearFirst: { type: 'boolean', description: 'Clear the field before typing (default true)' },
      },
      required: ['selector', 'text'],
    },
  },
  {
    name: 'browser_compose',
    description: 'Type a message with human composing behavior — includes mid-draft editing, re-reading, hesitation before send. Use this for DMs.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector of the message input' },
        text: { type: 'string', description: 'Message to compose' },
        sendSelector: { type: 'string', description: 'CSS selector of the send button (optional — adds hesitation before send)' },
      },
      required: ['selector', 'text'],
    },
  },
  {
    name: 'browser_browse_feed',
    description: 'Scroll and browse the current page naturally like a human reading a social media feed. Do this before DMing anyone.',
    inputSchema: {
      type: 'object',
      properties: {
        seconds: { type: 'number', description: 'How many seconds to browse (default: random 30-120s)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_view_profile',
    description: 'View a social media profile naturally — scrolls, hovers over photos, pauses. Do this before DMing someone.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'browser_between_messages',
    description: 'Wait naturally between sending DMs — uses realistic delays that increase per message sent.',
    inputSchema: {
      type: 'object',
      properties: {
        messageCount: { type: 'number', description: 'How many messages sent so far this session (affects wait time)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_scroll',
    description: 'Scroll the page in a human-like chunked manner.',
    inputSchema: {
      type: 'object',
      properties: {
        pixels: { type: 'number', description: 'Number of pixels to scroll' },
        direction: { type: 'string', enum: ['up', 'down'], description: 'Scroll direction (default: down)' },
      },
      required: ['pixels'],
    },
  },
  {
    name: 'browser_find',
    description: 'Find elements matching a CSS selector or text content.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to find' },
        text: { type: 'string', description: 'Text content to search for' },
        limit: { type: 'number', description: 'Maximum number of results to return (default: 10)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_get_text',
    description: 'Get text content of the page or a specific element.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector (omit for full page text)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_wait_for',
    description: 'Wait for a selector or text to appear on the page.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to wait for' },
        text: { type: 'string', description: 'Text content to wait for' },
        timeout: { type: 'number', description: 'Timeout in milliseconds (default: 10000)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_key',
    description: 'Press a keyboard key or combination (e.g. "Enter", "Control+a", "Escape").',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Key or key combo to press' },
      },
      required: ['key'],
    },
  },
  {
    name: 'browser_idle',
    description: 'Move the mouse naturally for a period — looks like the user is reading.',
    inputSchema: {
      type: 'object',
      properties: {
        ms: { type: 'number', description: 'Duration in milliseconds (default: random 1000-5000ms)' },
      },
      required: [],
    },
  },
  {
    name: 'browser_eval',
    description: 'Run JavaScript in the page context and return the result.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript code to evaluate' },
      },
      required: ['code'],
    },
  },
  {
    name: 'browser_cdp',
    description: 'Full Chrome DevTools Protocol passthrough — send ANY CDP command to the browser and get the raw result. This is the low-level protocol behind DevTools itself, so it reaches everything browser_eval cannot: HttpOnly cookies (Network.getAllCookies / Storage.getCookies — returns SID, HSID, SSID, __Secure-1PSID/3PSID, LOGIN_INFO with every attribute), network capture, request interception, DOM, page/target control, storage, security, emulation, tracing, etc. Pass a single method+params, or a batch via commands[] (run in order). Some domains must be enabled first (e.g. {method:"Network.enable"} before Network.* events); pass those as earlier commands. session:"browser" uses a browser-wide CDP session for browser/target/storage-level domains; default "page" attaches to the active (or pageId) tab. Optionally write the full result to outPath. Convenience: preset:"cookies" runs Network.getAllCookies for you.',
    inputSchema: {
      type: 'object',
      properties: {
        method: { type: 'string', description: 'CDP method, e.g. "Network.getAllCookies", "Storage.getCookies", "Page.captureScreenshot", "Target.getTargets", "Network.enable".' },
        params: { type: 'object', description: 'Params object for the method (CDP-specific). Omit if none.' },
        commands: { type: 'array', description: 'Batch: array of {method, params} run in order (use to enable a domain then call it). Overrides method/params if provided.', items: { type: 'object' } },
        session: { type: 'string', enum: ['page', 'browser'], description: 'CDP session scope. "page" (default) attaches to the tab; "browser" is browser-wide for Target/Browser/Storage-level domains.' },
        preset: { type: 'string', enum: ['cookies'], description: 'Shortcut: "cookies" runs Network.getAllCookies (all cookies incl. HttpOnly).' },
        outPath: { type: 'string', description: 'Optional absolute path to write the full JSON result to disk.' },
      },
      required: [],
    },
  },
  {
    name: 'browser_download',
    description: 'Download a file (image, PDF, etc.) to disk using the browser\'s authenticated session (cookies/referer apply, so it works on sites that block hotlinking). Provide a single url+path, or a batch via downloads[].',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Absolute URL of the file to download' },
        path: { type: 'string', description: 'Absolute destination file path (parent dirs auto-created)' },
        downloads: {
          type: 'array',
          description: 'Batch mode: array of { url, path } objects to download in sequence',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              path: { type: 'string' },
            },
            required: ['url', 'path'],
          },
        },
      },
      required: [],
    },
  },
]

// MULTI-INSTANCE: expose an optional `port` on EVERY tool so a subagent can target its
// own Chrome instance (default 9222). Each distinct port gets its own logged-in profile
// dir (~/.chrome-debug-profile-<port>), so parallel subagents never contend.
for (const t of TOOLS) {
  if (t.inputSchema && t.inputSchema.properties && !t.inputSchema.properties.port) {
    t.inputSchema.properties.port = {
      type: 'number',
      description: 'Optional Chrome instance port (default 9222). Pass your OWN port (e.g. 9223, 9224…) so this subagent drives its own browser with zero contention; each port uses its own logged-in profile dir (~/.chrome-debug-profile-<port>).',
    }
  }
}

// HEADLESS: every tool accepts an optional `headless` bool. It takes effect when the port's
// Chrome is LAUNCHED; passing a value that differs from the mode already running on that port
// quits and relaunches it in the requested mode. Omit it to keep the current/default mode.
for (const t of TOOLS) {
  if (t.inputSchema && t.inputSchema.properties && !t.inputSchema.properties.headless) {
    t.inputSchema.properties.headless = {
      type: 'boolean',
      description: 'Optional. true = run this port\'s Chrome headless (no visible window), false = headed. Sticky per port and applied at launch; passing a different value than the Chrome currently running on that port RELAUNCHES it in the new mode (same profile, logins survive). Omit to keep the current mode (server default: CHROME_MCP_HEADLESS env, else headed).',
    }
  }
}

// Every tool accepts an optional pageId to route the action to a specific tab
// (opened with browser_open_tab). Omit it to act on the active tab. Inject it once
// here so we don't repeat it in every schema above.
for (const t of TOOLS) {
  if (t.name === 'browser_open_tab') continue
  if (!t.inputSchema.properties.pageId) {
    t.inputSchema.properties.pageId = {
      type: 'string',
      description: 'Optional tab id from browser_open_tab — routes this action to that tab. Omit to use the active tab.',
    }
  }
}

// Dual namespace: every tool is exposed twice — `a_<tool>` = fast
// direct automation (may be bot-detected), `human_<tool>` = human.mjs behavior
// (undetectable). There is NO bare `browser_*` tool. Default to a_; if an a_ interaction
// is blocked / bot-flagged, retry the human_ variant (see CLAUDE.md).
const INTERACTION = new Set(['browser_click', 'browser_type', 'browser_compose', 'browser_scroll', 'browser_key', 'browser_navigate'])
function expandTools(tools) {
  const out = []
  for (const t of tools) {
    const isI = INTERACTION.has(t.name)
    out.push({ ...t, name: 'a_' + t.name, description: (isI ? `[AUTOMATION · fast/direct, may be bot-detected — if blocked use human_${t.name}] ` : '[AUTOMATION · direct] ') + t.description })
    out.push({ ...t, name: 'human_' + t.name, description: (isI ? '[HUMAN · human.mjs, undetectable] ' : '[HUMAN alias · same as a_ for read-only] ') + t.description })
  }
  return out
}

// ─── Tool handlers ───────────────────────────────────────────────────────────

async function handleTool(name, args) {
  try {
    // Strip the a_/human_ prefix → base tool name + interaction mode.
    let mode = 'auto'
    if (name.startsWith('human_')) { mode = 'human'; name = name.slice(6) }
    else if (name.startsWith('a_')) { mode = 'auto'; name = name.slice(2) }
    // Multi-instance: every tool may target a Chrome by `port` (default 9222) so subagents
    // each drive their own browser. browser_open_tab makes its own page; everything else
    // resolves a page (keyed or active) within that port's context.
    const port = Number(args.port) || DEFAULT_PORT
    // Headless is opt-in per call; undefined means "keep whatever this port is already doing".
    const headless = args.headless === undefined || args.headless === null ? undefined : truthy(args.headless)
    const page = name === 'browser_open_tab' ? null : await getPage(args.pageId, port, headless)

    switch (name) {
      case 'browser_screenshot': {
        // 🔴 fdrc 2026-10-01: page.screenshot() HANGS on pages with a continuously-repainting GPU canvas / live
        // <video> (e.g. the a live video stream viewer) — Playwright waits for a visually-stable frame that never comes.
        // Fix: bounded Playwright attempt (animations frozen), then fall back to RAW CDP Page.captureScreenshot,
        // which just grabs the current surface and does not wait for stability.
        let buf
        try {
          buf = await page.screenshot({ type: 'png', fullPage: args.fullPage ?? false, animations: 'disabled', caret: 'hide', timeout: 7000 })
        } catch (e) {
          const cdp = await page.context().newCDPSession(page)
          try {
            const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: !!args.fullPage })
            buf = Buffer.from(shot.data, 'base64')
          } finally { try { await cdp.detach() } catch {} }
        }
        const b64 = buf.toString('base64')
        // Save for debugging
        try {
          const dir = '/tmp/chrome-mcp-screenshots'
          fs.mkdirSync(dir, { recursive: true })
          const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
          fs.writeFileSync(`${dir}/screen-${ts}.png`, buf)
          fs.writeFileSync('/tmp/chrome-screenshot.png', buf)
        } catch {}
        return {
          content: [
            {
              type: 'image',
              data: b64,
              mimeType: 'image/png',
            },
          ],
        }
      }

      case 'browser_navigate': {
        if (mode === 'auto') await page.goto(args.url, { waitUntil: 'domcontentloaded' })
        else await humanNavigate(page, args.url, { readAfter: args.readAfter ?? true })
        return {
          content: [{ type: 'text', text: `Navigated (${mode}) to: ${args.url}\nURL: ${page.url()}` }],
        }
      }

      case 'browser_set_viewport': {
        // Reuse one CDP session per page so the emulation override persists
        // (a detached/GC'd session reverts the override).
        const vpContext = page.context()
        if (!vpContext._cdpSessions) vpContext._cdpSessions = new Map()
        let client = vpContext._cdpSessions.get(page)
        if (!client) {
          client = await vpContext.newCDPSession(page)
          vpContext._cdpSessions.set(page, client)
        }

        if (args.reset) {
          await client.send('Emulation.clearDeviceMetricsOverride').catch(() => {})
          await client.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {})
          await client.send('Emulation.setUserAgentOverride', { userAgent: '' }).catch(() => {})
          return { content: [{ type: 'text', text: 'Viewport emulation cleared — back to the real window size.' }] }
        }

        const PRESETS = {
          iphone:  { width: 390, height: 844,  deviceScaleFactor: 3, mobile: true,  ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' },
          ipad:    { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true,  ua: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' },
          desktop: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false, ua: null },
          desktopfull: { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false, ua: null },
        }
        const p = args.preset ? PRESETS[args.preset] : {}
        const width = args.width ?? p.width ?? 390
        const height = args.height ?? p.height ?? 844
        const deviceScaleFactor = args.deviceScaleFactor ?? p.deviceScaleFactor ?? 2
        const mobile = args.mobile ?? p.mobile ?? false

        await client.send('Emulation.setDeviceMetricsOverride', {
          width, height, deviceScaleFactor, mobile,
          screenWidth: width, screenHeight: height,
        })
        await client.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 }).catch(() => {})
        if (p.ua) await client.send('Emulation.setUserAgentOverride', { userAgent: p.ua }).catch(() => {})
        else if (args.preset === 'desktop' || args.preset === 'desktopfull') await client.send('Emulation.setUserAgentOverride', { userAgent: '' }).catch(() => {})

        return {
          content: [{ type: 'text', text: `Viewport set to ${width}x${height} @${deviceScaleFactor}x, mobile=${mobile}${args.preset ? ` (${args.preset})` : ''}. Take a browser_screenshot (fullPage:true for the whole page) to view it.` }],
        }
      }

      case 'browser_get_url': {
        const url = page.url()
        const title = await page.title()
        return {
          content: [{ type: 'text', text: JSON.stringify({ url, title }) }],
        }
      }

      case 'browser_open_tab': {
        const context = await ensureContext(port, headless)
        const p = await context.newPage()
        activeByPort.set(port, p)
        const id = registerPage(p)
        if (args.url) {
          await humanNavigate(p, args.url, { readAfter: false }).catch(async () => {
            await p.goto(args.url, { waitUntil: 'domcontentloaded' }).catch(() => {})
          })
        }
        return {
          content: [{ type: 'text', text: JSON.stringify({ pageId: id, url: p.url() }) }],
        }
      }

      case 'browser_close_tab': {
        const p = idToPage.get(args.pageId)
        if (!p) return errorResult(`No open tab with id "${args.pageId}".`)
        await p.close().catch(() => {})
        idToPage.delete(args.pageId)
        return { content: [{ type: 'text', text: `Closed tab ${args.pageId}.` }] }
      }

      case 'browser_get_tabs': {
        const context = await ensureContext(port, headless)
        const pages = context.pages()
        const activePage = activeByPort.get(port)
        const tabs = await Promise.all(
          pages.map(async (p, i) => ({
            pageId: pageIdOf(p),
            index: i,
            active: p === activePage,
            url: p.url(),
            title: await p.title().catch(() => ''),
          }))
        )
        return {
          content: [{ type: 'text', text: JSON.stringify(tabs, null, 2) }],
        }
      }

      case 'browser_switch_tab': {
        const context = await ensureContext(port, headless)
        const pages = context.pages()
        let target = null
        if (args.pageId) {
          target = idToPage.get(args.pageId)
          if (!target || target.isClosed()) return errorResult(`No open tab with id "${args.pageId}".`)
        } else {
          const idx = args.index
          if (idx == null || idx < 0 || idx >= pages.length) {
            return errorResult(`Provide a valid pageId or index (0-${pages.length - 1}).`)
          }
          target = pages[idx]
        }
        activeByPort.set(port, target)
        registerPage(target)
        await target.bringToFront().catch(() => {})
        return {
          content: [{ type: 'text', text: `Switched to tab ${pageIdOf(target)}: ${target.url()}` }],
        }
      }

      case 'browser_click': {
        const { selector, x, y, description } = args
        if (!selector && x == null) {
          return errorResult('Provide either selector or x/y coordinates.')
        }
        const target = selector ?? { x, y }
        if (description) process.stderr.write(`[click] ${description}\n`)
        if (mode === 'auto') {
          if (selector) await page.click(selector, { timeout: 8000 })
          else await page.mouse.click(x, y)
        } else {
          await humanClick(page, target)
          await sleep(randomBetween(500, 1500))
        }
        return {
          content: [{ type: 'text', text: `Clicked (${mode}): ${description ?? selector ?? `(${x},${y})`}` }],
        }
      }

      case 'browser_type': {
        if (mode === 'auto') {
          if (args.clearFirst === false) await page.locator(args.selector).pressSequentially(args.text)
          else await page.fill(args.selector, args.text)
        } else if (args.compose) {
          // Use humanCompose for messages — includes editing, hesitation, re-reading
          await humanCompose(page, args.selector, args.text)
        } else {
          await humanType(page, args.selector, args.text, { clearFirst: args.clearFirst ?? true })
        }
        return {
          content: [{ type: 'text', text: `Typed (${mode}) into ${args.selector}` }],
        }
      }

      case 'browser_scroll': {
        if (mode === 'auto') await page.mouse.wheel(0, (args.direction === 'up' ? -1 : 1) * args.pixels)
        else await humanScroll(page, args.pixels, args.direction ?? 'down')
        return {
          content: [{ type: 'text', text: `Scrolled (${mode}) ${args.direction ?? 'down'} by ${args.pixels}px` }],
        }
      }

      case 'browser_find': {
        const limit = args.limit ?? 10
        let results = []

        if (args.selector) {
          const elements = await page.$$(args.selector)
          for (const el of elements.slice(0, limit)) {
            const box = await el.boundingBox()
            const text = await el.textContent().catch(() => '')
            results.push({
              selector: args.selector,
              text: text?.trim().slice(0, 200) ?? '',
              x: box?.x ?? 0,
              y: box?.y ?? 0,
              width: box?.width ?? 0,
              height: box?.height ?? 0,
            })
          }
        } else if (args.text) {
          const elements = await page.$$(`text=${args.text}`)
          for (const el of elements.slice(0, limit)) {
            const box = await el.boundingBox()
            const text = await el.textContent().catch(() => '')
            const tagName = await el.evaluate(e => e.tagName.toLowerCase()).catch(() => '')
            results.push({
              selector: tagName,
              text: text?.trim().slice(0, 200) ?? '',
              x: box?.x ?? 0,
              y: box?.y ?? 0,
              width: box?.width ?? 0,
              height: box?.height ?? 0,
            })
          }
        }

        return {
          content: [{ type: 'text', text: JSON.stringify(results, null, 2) }],
        }
      }

      case 'browser_get_text': {
        let text
        if (args.selector) {
          const el = await page.$(args.selector)
          if (!el) return errorResult(`Element not found: ${args.selector}`)
          text = await el.textContent()
        } else {
          text = await page.evaluate(() => document.body.innerText)
        }
        // Clean whitespace and truncate
        const cleaned = (text ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 8000)
        return {
          content: [{ type: 'text', text: cleaned }],
        }
      }

      case 'browser_wait_for': {
        const timeout = args.timeout ?? 10000
        if (args.selector) {
          await page.waitForSelector(args.selector, { timeout })
          return { content: [{ type: 'text', text: `Selector appeared: ${args.selector}` }] }
        } else if (args.text) {
          await page.waitForFunction(
            text => document.body.innerText.includes(text),
            args.text,
            { timeout }
          )
          return { content: [{ type: 'text', text: `Text appeared: ${args.text}` }] }
        }
        return errorResult('Provide selector or text to wait for.')
      }

      case 'browser_key': {
        if (mode === 'auto') {
          await page.keyboard.press(/^enter$/i.test(args.key) ? 'Enter' : args.key)
        } else if (/^enter$/i.test(args.key)) {
          // Human-timed key press (hesitation before/after) — never a bare robotic press.
          await humanPressEnter(page)
        } else {
          await humanShortcut(page, args.key)
        }
        return {
          content: [{ type: 'text', text: `Pressed key (${mode}): ${args.key}` }],
        }
      }

      case 'browser_idle': {
        await humanIdle(page, args.ms)
        return {
          content: [{ type: 'text', text: `Idled for ~${args.ms ?? 'random'} ms` }],
        }
      }

      case 'browser_eval': {
        // 🔴 browser_eval is READ-ONLY: never use it to perform
        // interactions. Typing, clicking, focusing-to-type, setting input values,
        // submitting forms, or synthesizing events MUST go through the human.mjs-backed
        // tools (browser_click / browser_type / browser_compose / browser_key) so every
        // interaction is human-like. chrome-mcp refuses robotic input by design.
        if (/\.click\s*\(|\.value\s*=|dispatchEvent|execCommand|\.submit\s*\(|\.setSelectionRange/i.test(args.code)) {
          return errorResult('a_browser_eval is read-only — it cannot perform interactions (click / set .value / dispatchEvent / submit). Use the click/type tools instead: a_/human_ browser_click, browser_type, browser_compose, or browser_key.')
        }
        const result = await page.evaluate(code => {
          // eslint-disable-next-line no-eval
          return eval(code)
        }, args.code)
        const str = result === undefined ? 'undefined' : JSON.stringify(result)
        return {
          content: [{ type: 'text', text: str }],
        }
      }

      case 'browser_compose': {
        if (mode === 'auto') {
          await page.fill(args.selector, args.text)
          if (args.sendSelector) await page.click(args.sendSelector)
        } else {
          await humanCompose(page, args.selector, args.text)
          if (args.sendSelector) await humanPreSend(page, args.sendSelector)
        }
        return { content: [{ type: 'text', text: `Message composed (${mode}).` }] }
      }

      case 'browser_cdp': {
        // Full DevTools Protocol passthrough. Reaches everything browser_eval can't —
        // HttpOnly cookies, network capture, DOM, target/browser control, storage, etc.
        const scope = args.session === 'browser' ? 'browser' : 'page'
        const cdpContext = page.context()

        // Reuse one CDP client per (page, scope) so enabled domains / listeners persist.
        if (!cdpContext._cdpPassthru) cdpContext._cdpPassthru = new Map()
        const key = scope + ':' + (scope === 'browser' ? 'browser' : (args.pageId || 'active'))
        let client = cdpContext._cdpPassthru.get(key)
        if (!client) {
          if (scope === 'browser') {
            // Browser-wide session for Target/Browser/Storage-level domains.
            const browser = cdpContext.browser()
            if (browser && browser.newBrowserCDPSession) {
              client = await browser.newBrowserCDPSession()
            } else {
              // Persistent context has no .browser() handle — fall back to a page session,
              // which still serves Storage.*/Network.* (they operate on the default context).
              client = await cdpContext.newCDPSession(page)
            }
          } else {
            client = await cdpContext.newCDPSession(page)
          }
          cdpContext._cdpPassthru.set(key, client)
        }

        // Build the command list.
        let cmds = []
        if (Array.isArray(args.commands) && args.commands.length) {
          cmds = args.commands
        } else if (args.preset === 'cookies') {
          cmds = [{ method: 'Network.getAllCookies' }]
        } else if (args.method) {
          cmds = [{ method: args.method, params: args.params || {} }]
        } else {
          return errorResult('browser_cdp: provide method (+params), or commands[], or preset:"cookies".')
        }

        const results = []
        for (const c of cmds) {
          if (!c || !c.method) {
            results.push({ method: c && c.method, ok: false, error: 'missing method' })
            continue
          }
          try {
            const r = await client.send(c.method, c.params || {})
            results.push({ method: c.method, ok: true, result: r })
          } catch (e) {
            results.push({ method: c.method, ok: false, error: e.message })
          }
        }

        // Single command → return its result directly; batch → return the array.
        const payload = results.length === 1 ? results[0] : results
        if (args.outPath) {
          try {
            fs.mkdirSync(args.outPath.replace(/\/[^/]*$/, ''), { recursive: true })
            fs.writeFileSync(args.outPath, JSON.stringify(payload, null, 2))
          } catch (e) {
            return errorResult('CDP ran but writing outPath failed: ' + e.message)
          }
        }
        return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] }
      }

      case 'browser_download': {
        // Build the work list (single or batch)
        const jobs = Array.isArray(args.downloads) && args.downloads.length
          ? args.downloads
          : (args.url && args.path ? [{ url: args.url, path: args.path }] : [])
        if (!jobs.length) {
          return errorResult('Provide url+path, or a non-empty downloads[] array.')
        }
        const results = []
        for (const job of jobs) {
          try {
            if (!job.url || !job.path) {
              results.push({ url: job.url, path: job.path, ok: false, error: 'missing url or path' })
              continue
            }
            // page.request shares the browser context's cookie jar — authenticated fetch.
            const resp = await page.request.get(job.url, {
              headers: { referer: page.url() },
              timeout: 30000,
            })
            if (!resp.ok()) {
              results.push({ url: job.url, path: job.path, ok: false, error: `HTTP ${resp.status()}` })
              continue
            }
            const body = await resp.body()
            fs.mkdirSync(job.path.replace(/\/[^/]*$/, ''), { recursive: true })
            fs.writeFileSync(job.path, body)
            results.push({
              url: job.url,
              path: job.path,
              ok: true,
              bytes: body.length,
              contentType: resp.headers()['content-type'] ?? '',
            })
          } catch (e) {
            results.push({ url: job.url, path: job.path, ok: false, error: e.message })
          }
        }
        return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] }
      }

      case 'browser_browse_feed': {
        const ms = args.seconds ? args.seconds * 1000 : undefined
        await humanBrowseFeed(page, { duration: ms })
        return { content: [{ type: 'text', text: 'Finished browsing feed.' }] }
      }

      case 'browser_view_profile': {
        await humanViewProfile(page)
        return { content: [{ type: 'text', text: 'Finished viewing profile.' }] }
      }

      case 'browser_between_messages': {
        await humanBetweenMessages(page, args.messageCount ?? 1)
        return { content: [{ type: 'text', text: 'Wait complete.' }] }
      }

      default:
        return errorResult(`Unknown tool: ${name}`)
    }
  } catch (err) {
    const msg = err.message ?? ''
    if (
      msg.includes('Target closed') || msg.includes('Browser closed') ||
      msg.includes('browser has been closed') || msg.includes('context or browser has been closed') ||
      msg.includes('No browser contexts') || msg.includes('No open pages') ||
      msg.includes('Connection refused') || msg.includes('WebSocket') ||
      msg.includes('Target page') || msg.includes('Session closed')
    ) {
      await resetContext()
    }
    return errorResult(msg)
  }
}

// ─── MCP HTTP Server setup ───────────────────────────────────────────────────

const PORT = 7779

function buildServer() {
  const mcpServer = new Server(
    { name: 'chrome-mcp', version: '1.0.0' },
    { capabilities: { tools: {} } }
  )
  mcpServer.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: expandTools(TOOLS) }))
  mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params
    // 2026-12-08 ("make all chrome mcp calls have 30s limit so u can fix quicker"): every tool call is capped at
    // CHROME_MCP_TOOL_TIMEOUT_MS (default 30 s). On timeout the call returns a clear error and that port's cached connection
    // is dropped (resetContext only forgets the cache - it never closes a browser), so the next call reconnects fresh.
    const a = args ?? {}; const LIMIT = Number(process.env.CHROME_MCP_TOOL_TIMEOUT_MS || 30000)
    let timer
    const timeout = new Promise(res => { timer = setTimeout(() => {
      const port = a.port ?? DEFAULT_PORT
      process.stderr.write(`[chrome-mcp] TIMEOUT ${LIMIT}ms: ${name} on port ${port} - dropping cached connection\n`)
      resetContext(port).catch(() => {})
      res({ content: [{ type: 'text', text: `TIMEOUT: ${name} took longer than ${LIMIT / 1000}s on port ${port}. The cached browser connection was reset; retry or investigate.` }], isError: true })
    }, LIMIT) })
    try { return await Promise.race([handleTool(name, a), timeout]) } finally { clearTimeout(timer) }
  })
  return mcpServer
}

const app = express()
app.use(express.json())

app.get('/health', (_req, res) => res.send('ok'))

// Stateless MCP: fresh Server + Transport per request. This is the documented
// pattern for sessionless StreamableHTTP and avoids the re-initialize 500 that
// a single shared transport throws when a client initializes more than once.
app.all('/mcp', async (req, res) => {
  // Claude Code doesn't always send Accept: text/event-stream — patch it in
  if (!req.headers['accept']?.includes('text/event-stream')) {
    req.headers['accept'] = 'application/json, text/event-stream'
  }
  const server = buildServer()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
  res.on('close', () => {
    transport.close().catch(() => {})
    server.close().catch(() => {})
  })
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (err) {
    process.stderr.write(`[chrome-mcp] request error: ${err.stack || err.message}\n`)
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: String(err.message || err) },
        id: null,
      })
    }
  }
})

app.listen(PORT, '127.0.0.1', () => {
  process.stderr.write(`[chrome-mcp] HTTP server listening on http://localhost:${PORT}/mcp\n`)
})
