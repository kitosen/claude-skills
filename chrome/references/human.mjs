/**
 * human.mjs — Exhaustive human behavior simulation for Playwright
 *
 * Covers: mouse physics, typing psychology, reading patterns, attention drift,
 * fatigue, fat-finger errors, scroll physics, tab switching, keyboard habits,
 * form quirks, session pacing, and social media specific behaviors.
 *
 * SEARCH BEHAVIOR RULE (humanlike): Humans don't paste results URLs into the
 * address bar. To search, click the page's search bar and type the query there,
 * then submit. If the page has no search bar, go to https://www.google.com
 * (homepage) and use ITS search bar. Never navigate to google.com/search?q=...
 * directly — it's robotic and triggers omnibox/contextual-tasks redirects.
 */

// ─── OS-level mouse (makes cursor visually move on screen) ───────────────────
let robot = null
try {
  const mod = await import('@jitsi/robotjs')
  robot = mod.default
  robot.setMouseDelay(0) // no extra delay — we handle timing ourselves
} catch {
  // robotjs not available — cursor won't move on screen but CDP events still work
}

// Chrome window offset on screen — viewport coords need this to map to screen coords
let windowOffset = { x: 0, y: 0 }

export async function detectWindowOffset(page) {
  if (!robot) return
  try {
    const win = await page.evaluate(() => ({
      screenX: window.screenX,
      screenY: window.screenY,
      toolbarH: window.outerHeight - window.innerHeight,
      sidebarW: Math.max(0, window.outerWidth - window.innerWidth),
    }))
    windowOffset = {
      x: win.screenX + win.sidebarW,
      y: win.screenY + win.toolbarH,
    }
    process.stderr.write(`[chrome-mcp] offset x=${windowOffset.x} y=${windowOffset.y}\n`)
  } catch (e) {
    process.stderr.write(`[chrome-mcp] detectWindowOffset error: ${e.message}\n`)
  }
}

function toScreen(vx, vy) {
  return {
    x: Math.round(vx + windowOffset.x),
    y: Math.round(vy + windowOffset.y),
  }
}

// ─── Internal state ──────────────────────────────────────────────────────────

const state = {
  mouse: { x: 0, y: 0 },
  sessionStart: Date.now(),
  actionsThisSession: 0,
  lastActionTime: Date.now(),
  typingFatigue: 0,
  viewportWidth: 1280,
  viewportHeight: 800,
}

// ─── Math helpers ─────────────────────────────────────────────────────────────

function gauss(mean = 0, std = 1) {
  let u = 0, v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}
function clamp(val, min, max) { return Math.max(min, Math.min(max, val)) }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min }
function randFloat(min, max) { return Math.random() * (max - min) + min }
function sleep(ms) { return new Promise(r => setTimeout(r, Math.max(0, ms))) }

function cubicBezier(t, p0, p1, p2, p3) {
  const mt = 1 - t
  return {
    x: mt**3*p0.x + 3*mt**2*t*p1.x + 3*mt*t**2*p2.x + t**3*p3.x,
    y: mt**3*p0.y + 3*mt**2*t*p1.y + 3*mt*t**2*p2.y + t**3*p3.y,
  }
}
function easeInOut(t) { return t < 0.5 ? 2*t*t : -1+(4-2*t)*t }
function fatigueMult() {
  const minutes = (Date.now() - state.sessionStart) / 60000
  return 1 + clamp(minutes / 30, 0, 0.5)
}

// ─── Mouse movement ───────────────────────────────────────────────────────────

export async function humanMove(page, targetX, targetY, opts = {}) {
  const { fast = false, precise = false } = opts
  try {
    const vp = page.viewportSize()
    if (vp) { state.viewportWidth = vp.width; state.viewportHeight = vp.height }
  } catch {}

  const from = { ...state.mouse }
  const dist = Math.hypot(targetX - from.x, targetY - from.y)
  if (dist < 2) return

  const perpX = -(targetY - from.y) / (dist || 1)
  const perpY = (targetX - from.x) / (dist || 1)
  const wobble = fast ? 20 : randFloat(30, Math.min(150, dist * 0.4))

  const cp1 = {
    x: from.x + (targetX - from.x) * randFloat(0.2, 0.4) + perpX * randFloat(-wobble, wobble),
    y: from.y + (targetY - from.y) * randFloat(0.2, 0.4) + perpY * randFloat(-wobble, wobble),
  }
  const cp2 = {
    x: from.x + (targetX - from.x) * randFloat(0.6, 0.8) + perpX * randFloat(-wobble, wobble),
    y: from.y + (targetY - from.y) * randFloat(0.6, 0.8) + perpY * randFloat(-wobble, wobble),
  }

  const willOvershoot = !precise && Math.random() < 0.15 && dist > 100
  const overshootDist = willOvershoot ? randFloat(8, 25) : 0
  const angle = Math.atan2(targetY - from.y, targetX - from.x)
  const overshootTarget = {
    x: targetX + Math.cos(angle) * overshootDist,
    y: targetY + Math.sin(angle) * overshootDist,
  }

  const steps = fast ? randInt(10, 20) : randInt(30, 60)
  const baseSpeed = fast ? 5 : randFloat(8, 18) * fatigueMult()

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const easedT = easeInOut(t)
    const pos = cubicBezier(easedT, from, cp1, cp2, willOvershoot ? overshootTarget : { x: targetX, y: targetY })
    const tremor = precise ? 0.3 : randFloat(0, 1.2)
    const mx = clamp(pos.x + gauss(0, tremor), 0, state.viewportWidth)
    const my = clamp(pos.y + gauss(0, tremor), 0, state.viewportHeight)
    await page.mouse.move(mx, my)
    if (robot) { const s = toScreen(mx, my); robot.moveMouse(s.x, s.y) }
    state.mouse = { x: mx, y: my }
    const speedMult = 0.3 + 1.4 * Math.sin(t * Math.PI)
    await sleep(baseSpeed / speedMult + gauss(0, 2))
  }

  if (willOvershoot) {
    await sleep(randFloat(40, 120))
    await humanMove(page, targetX, targetY, { fast: true, precise: true })
    return
  }
  state.mouse = { x: targetX, y: targetY }
}

export async function humanGlance(page) {
  const x = randInt(50, state.viewportWidth - 50)
  const y = randInt(50, state.viewportHeight - 50)
  await humanMove(page, x, y)
  await sleep(randFloat(100, 500))
}

export async function humanDrift(page, driftX = 0, driftY = 50) {
  const steps = randInt(8, 15)
  for (let i = 0; i < steps; i++) {
    const nx = clamp(state.mouse.x + driftX / steps + gauss(0, 2), 0, state.viewportWidth)
    const ny = clamp(state.mouse.y + driftY / steps + gauss(0, 2), 0, state.viewportHeight)
    await page.mouse.move(nx, ny)
    state.mouse = { x: nx, y: ny }
    await sleep(randFloat(60, 180))
  }
}

// ─── Clicking ─────────────────────────────────────────────────────────────────

export async function humanClick(page, target, opts = {}) {
  const { double = false, right = false } = opts
  state.actionsThisSession++

  let clickX, clickY
  if (typeof target === 'string') {
    const el = page.locator(target).first()
    await el.waitFor({ timeout: 8000 })
    const box = await el.boundingBox()
    if (!box) throw new Error('Element has no bounding box')
    const padX = box.width * 0.15
    const padY = box.height * 0.15
    clickX = box.x + padX + Math.random() * (box.width - 2 * padX) + gauss(0, 2)
    clickY = box.y + padY + Math.random() * (box.height - 2 * padY) + gauss(0, 2)
  } else {
    clickX = target.x + gauss(0, 3)
    clickY = target.y + gauss(0, 3)
  }

  await humanMove(page, clickX, clickY)

  await sleep(200) // 0.2s hover before click

  // Occasional misclick
  if (Math.random() < 0.02 && typeof target === 'string') {
    await page.mouse.down(); await sleep(randFloat(30, 80)); await page.mouse.up()
    await sleep(randFloat(200, 500))
    await humanMove(page, clickX + randFloat(-15, 15), clickY + randFloat(-15, 15), { fast: true })
    await sleep(randFloat(100, 300))
    await humanMove(page, clickX, clickY, { fast: true, precise: true })
    await sleep(randFloat(50, 150))
  }

  if (double) {
    await page.mouse.dblclick(clickX, clickY)
  } else if (right) {
    await page.mouse.click(clickX, clickY, { button: 'right' })
  } else {
    await page.mouse.down()
    await sleep(randFloat(50, 180))
    await page.mouse.up()
  }

  await sleep(randFloat(100, 400))
  state.lastActionTime = Date.now()
}

// ─── Typing ───────────────────────────────────────────────────────────────────

const ADJACENT_KEYS = {
  a:['s','q','z'], s:['a','d','w'], d:['s','f','e'], f:['d','g','r'],
  g:['f','h','t'], h:['g','j','y'], j:['h','k','u'], k:['j','l','i'],
  l:['k','o','p'], e:['w','r','d'], r:['e','t','f'], t:['r','y','g'],
  y:['t','u','h'], u:['y','i','j'], i:['u','o','k'], o:['i','p','l'],
  n:['b','m','h'], m:['n','k','j'], b:['v','n','g'],
}

// Map from character to the physical key name Playwright expects.
// Fires keydown → keypress → keyup — identical to a real key press.
// Falls back to insertText only for characters with no key name (emoji, accents, etc.)
const CHAR_TO_KEY = {
  ' ': 'Space', '\n': 'Enter', '\t': 'Tab',
  '.': 'Period', ',': 'Comma', '!': 'Shift+Digit1', '?': 'Shift+Slash',
  ':': 'Shift+Semicolon', ';': 'Semicolon', '"': 'Shift+Quote', "'": 'Quote',
  '-': 'Minus', '_': 'Shift+Minus', '=': 'Equal', '+': 'Shift+Equal',
  '/': 'Slash', '\\': 'Backslash', '@': 'Shift+Digit2', '#': 'Shift+Digit3',
  '$': 'Shift+Digit4', '%': 'Shift+Digit5', '^': 'Shift+Digit6',
  '&': 'Shift+Digit7', '*': 'Shift+Digit8', '(': 'Shift+Digit9',
  ')': 'Shift+Digit0', '[': 'BracketLeft', ']': 'BracketRight',
  '{': 'Shift+BracketLeft', '}': 'Shift+BracketRight', '`': 'Backquote',
  '~': 'Shift+Backquote', '<': 'Shift+Comma', '>': 'Shift+Period',
}

/**
 * Press a single character using real keydown/keyup events — NOT insertText.
 * This is what a real human produces: full keyboard event chain per key.
 */
async function pressChar(page, char) {
  // Alphabetic: use Key<X> with optional Shift for uppercase
  if (char.match(/^[a-z]$/)) {
    await page.keyboard.down('Key' + char.toUpperCase())
    await sleep(randFloat(30, 80)) // keydown → keyup hold time
    await page.keyboard.up('Key' + char.toUpperCase())
    return
  }
  if (char.match(/^[A-Z]$/)) {
    await page.keyboard.down('Shift')
    await sleep(randFloat(10, 30)) // Shift down before key
    await page.keyboard.down('Key' + char)
    await sleep(randFloat(30, 70))
    await page.keyboard.up('Key' + char)
    await sleep(randFloat(5, 20))
    await page.keyboard.up('Shift')
    return
  }
  // Digits
  if (char.match(/^[0-9]$/)) {
    await page.keyboard.down('Digit' + char)
    await sleep(randFloat(30, 80))
    await page.keyboard.up('Digit' + char)
    return
  }
  // Known punctuation/symbols
  if (CHAR_TO_KEY[char]) {
    await page.keyboard.press(CHAR_TO_KEY[char])
    return
  }
  // Fallback for special characters (emoji, accented, etc.) — still one char
  await page.keyboard.type(char)
}

export async function humanType(page, selector, text, opts = {}) {
  const { clearFirst = true, wpm = randFloat(55, 85) } = opts

  if (clearFirst) {
    await humanClick(page, selector)
    await sleep(randFloat(100, 300))
    await page.keyboard.down('Meta')
    await sleep(randFloat(10, 30))
    await page.keyboard.press('KeyA')
    await sleep(randFloat(10, 30))
    await page.keyboard.up('Meta')
    await sleep(randFloat(50, 150))
    await page.keyboard.press('Backspace')
    await sleep(randFloat(100, 200))
  }

  const msPerChar = (60 / (wpm * 5)) * 1000
  const words = text.split(' ')

  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi]

    // Thinking pause before some words
    if (wi > 0 && Math.random() < 0.08) await sleep(randFloat(400, 1200))

    // Burst mode: type a chunk faster
    const isBurst = Math.random() < 0.3
    const burstMult = isBurst ? randFloat(0.5, 0.75) : 1.0

    for (let ci = 0; ci < word.length; ci++) {
      const char = word[ci]
      state.typingFatigue = clamp(state.typingFatigue + 0.001, 0, 0.4)
      const typoChance = 0.02 + state.typingFatigue * 0.05

      // Typo: press adjacent key, notice, backspace, retype
      if (Math.random() < typoChance && char.match(/[a-zA-Z]/) && ADJACENT_KEYS[char.toLowerCase()]) {
        const adj = ADJACENT_KEYS[char.toLowerCase()]
        const wrongChar = adj[randInt(0, adj.length - 1)]
        await pressChar(page, char === char.toUpperCase() ? wrongChar.toUpperCase() : wrongChar)
        await sleep(randFloat(80, 300)) // takes a moment to notice
        await page.keyboard.press('Backspace')
        await sleep(randFloat(50, 150))
      }

      // Accidental double key (finger slips and hits key twice)
      if (Math.random() < 0.005) {
        await pressChar(page, char)
        await sleep(randFloat(20, 60))
        await page.keyboard.press('Backspace')
        await sleep(randFloat(40, 100))
      }

      // The actual character — one real key press
      await pressChar(page, char)

      // Per-character timing with gaussian noise + fatigue
      const delay = Math.max(20,
        msPerChar * burstMult
        + gauss(0, msPerChar * 0.35)
        + state.typingFatigue * msPerChar * 0.5
      )
      await sleep(delay)
    }

    // Space between words
    if (wi < words.length - 1) {
      await pressChar(page, ' ')
      await sleep(msPerChar * randFloat(1.1, 1.8)) // inter-word pause
    }

    // Long pause every 8–20 words (re-reading, thinking)
    if (wi > 0 && wi % randInt(8, 20) === 0) {
      await sleep(randFloat(500, 1800))
      if (Math.random() < 0.4) await humanGlance(page)
    }
  }

  state.typingFatigue = Math.max(0, state.typingFatigue - 0.1)
  state.lastActionTime = Date.now()
}

export async function humanCompose(page, selector, text) {
  await humanClick(page, selector)
  await sleep(randFloat(500, 1500))

  const willEdit = Math.random() < 0.25 && text.length > 30
  if (willEdit) {
    const cutPoint = randInt(Math.floor(text.length * 0.3), Math.floor(text.length * 0.6))
    await humanType(page, selector, text.slice(0, cutPoint), { clearFirst: true })
    await sleep(randFloat(800, 2000))
    const deleteWords = randInt(2, 6)
    const wordsToDelete = text.slice(0, cutPoint).split(' ').slice(-deleteWords).join(' ')
    for (let i = 0; i < wordsToDelete.length + 1; i++) {
      await page.keyboard.press('Backspace')
      await sleep(randFloat(30, 80))
    }
    await sleep(randFloat(300, 800))
    await humanType(page, selector, text.slice(cutPoint - wordsToDelete.length - 1), { clearFirst: false })
  } else {
    await humanType(page, selector, text, { clearFirst: true })
  }

  await sleep(randFloat(1000, 3000))
  if (Math.random() < 0.5) await humanGlance(page)
}

// ─── Scrolling ────────────────────────────────────────────────────────────────

export async function humanScroll(page, pixels, direction = 'down') {
  const sign = direction === 'down' ? 1 : -1
  const numChunks = randInt(3, 9)
  const chunks = []
  let remaining = Math.abs(pixels)

  for (let i = 0; i < numChunks - 1; i++) {
    const chunk = remaining * randFloat(0.05, 0.35)
    chunks.push(chunk * sign)
    remaining -= chunk
  }
  chunks.push(remaining * sign)

  for (let i = 0; i < chunks.length; i++) {
    await page.mouse.wheel(gauss(0, 3), chunks[i])
    await sleep(i > 0 && i < chunks.length - 1 ? randFloat(80, 300) : randFloat(20, 80))
    if (Math.random() < 0.15) {
      await sleep(randFloat(400, 1500))
      if (Math.random() < 0.3) await humanDrift(page, randFloat(-20, 20), 0)
    }
  }

  if (Math.random() < 0.2 && pixels > 200) {
    const overshoot = randFloat(30, 80)
    await page.mouse.wheel(0, overshoot * sign)
    await sleep(randFloat(100, 300))
    await page.mouse.wheel(0, -overshoot * sign * randFloat(0.6, 1.0))
  }

  if (direction === 'down' && Math.random() < 0.12 && pixels > 150) {
    await sleep(randFloat(500, 1500))
    await humanScroll(page, randFloat(50, 150), 'up')
  }

  state.lastActionTime = Date.now()
}

export async function humanReadPage(page, opts = {}) {
  const { maxScrolls = randInt(3, 8) } = opts
  for (let i = 0; i < maxScrolls; i++) {
    await humanScroll(page, randFloat(150, 450), 'down')
    await sleep(i < 2 ? randFloat(1500, 4000) : randFloat(500, 2000))
    if (Math.random() < 0.4) await humanDrift(page, randFloat(-30, 30), randFloat(20, 80))
    if (Math.random() < 0.25) { await humanGlance(page); await sleep(randFloat(300, 800)) }
  }
}

// ─── Idle & attention ─────────────────────────────────────────────────────────

export async function humanIdle(page, ms) {
  const duration = ms || randFloat(1500, 5000)
  const end = Date.now() + duration

  while (Date.now() < end) {
    const remaining = end - Date.now()
    if (remaining < 100) break
    const action = Math.random()

    if (action < 0.35) {
      await humanGlance(page)
    } else if (action < 0.55) {
      await humanDrift(page, gauss(0, 15), gauss(10, 30))
    } else if (action < 0.70) {
      for (let i = 0; i < randInt(3, 8); i++) {
        await page.mouse.move(
          clamp(state.mouse.x + gauss(0, 1.5), 0, state.viewportWidth),
          clamp(state.mouse.y + gauss(0, 1.5), 0, state.viewportHeight)
        )
        await sleep(randFloat(30, 100))
      }
    } else {
      await sleep(randFloat(200, Math.min(1000, remaining)))
    }
  }
}

export async function humanGetDistracted(page) {
  if (Math.random() > 0.15) return
  const context = page.context()
  const pages = context.pages()
  if (pages.length < 2) return
  const others = pages.filter(p => p !== page)
  const other = others[randInt(0, others.length - 1)]
  try {
    await other.bringToFront()
    await sleep(randFloat(2000, 8000))
    if (Math.random() < 0.4) await humanScroll(other, randFloat(100, 300), 'down')
    await page.bringToFront()
    await sleep(randFloat(500, 1500))
  } catch {}
}

export async function humanHesitate(page, targetSelector) {
  try {
    const box = await page.locator(targetSelector).first().boundingBox()
    if (!box) return
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    await humanMove(page, cx, cy)
    await sleep(randFloat(300, 800))
    if (Math.random() < 0.4) {
      await humanMove(page, cx + randFloat(-80, 80), cy + randFloat(-50, 50))
      await sleep(randFloat(500, 2000))
      await humanMove(page, cx, cy)
      await sleep(randFloat(200, 600))
    }
  } catch {}
}

export async function humanCuriousHover(page, selector) {
  try {
    const box = await page.locator(selector).first().boundingBox()
    if (!box) return
    await humanMove(page, box.x + box.width * randFloat(0.2, 0.8), box.y + box.height * 0.5)
    await sleep(randFloat(300, 1200))
    await humanMove(page, state.mouse.x + randFloat(-50, 50), state.mouse.y + randFloat(20, 60))
  } catch {}
}

export async function humanReadText(page, selector) {
  try {
    const el = page.locator(selector).first()
    const box = await el.boundingBox()
    if (!box) { await humanIdle(page, randFloat(1000, 3000)); return }
    const text = await el.textContent()
    const wordCount = (text || '').split(/\s+/).length
    const duration = (wordCount / 200) * 60000 * randFloat(0.6, 1.4)
    const fPoints = [
      { x: box.x + box.width * 0.1, y: box.y + box.height * 0.1 },
      { x: box.x + box.width * 0.8, y: box.y + box.height * 0.1 },
      { x: box.x + box.width * 0.1, y: box.y + box.height * 0.3 },
      { x: box.x + box.width * 0.5, y: box.y + box.height * 0.3 },
      { x: box.x + box.width * 0.1, y: box.y + box.height * 0.5 },
      { x: box.x + box.width * 0.1, y: box.y + box.height * 0.8 },
    ]
    for (const pt of fPoints) {
      await humanMove(page, pt.x, pt.y)
      await sleep((duration / fPoints.length) * randFloat(0.7, 1.3))
    }
  } catch {
    await humanIdle(page, randFloat(1000, 2500))
  }
}

// ─── Navigation ───────────────────────────────────────────────────────────────

/**
 * CORE RULE: Never navigate directly to a URL.
 * Always go through Google search first — exactly like a human would.
 *
 * humanSearchAndGo(page, 'youtube') → google.com → type "youtube" → click result
 * humanSearchAndGo(page, 'instagram nate b jones') → google → type → click
 */
export async function humanSearchAndGo(page, query, opts = {}) {
  const { resultIndex = 0, siteName = null } = opts
  // siteName: if provided, click the result whose URL contains this string
  // resultIndex: fallback — click the Nth organic result

  // 1. Go to Google (the only allowed direct navigation)
  await sleep(randFloat(300, 900))
  await page.goto('https://www.google.com', { waitUntil: 'domcontentloaded' })
  await sleep(randFloat(800, 2000))
  await humanWarmup(page)

  // 2. Click search box and type query
  const searchBox = 'textarea[name="q"], input[name="q"]'
  await page.waitForSelector(searchBox, { timeout: 8000 })
  await humanClick(page, searchBox)
  await sleep(randFloat(200, 600))
  await humanType(page, searchBox, query, { clearFirst: false })

  // 3. Pause to re-read query (humans check before submitting)
  await sleep(randFloat(400, 1200))

  // 4. Press Enter to search
  await page.keyboard.press('Enter')
  await page.waitForLoadState('domcontentloaded')
  await sleep(randFloat(1000, 2500))

  // 5. Browse results briefly (never click instantly)
  await humanIdle(page, randFloat(1500, 3500))
  await humanScroll(page, randFloat(100, 250), 'down')
  await sleep(randFloat(500, 1500))

  // 6. Find and click the right result
  let clicked = false

  if (siteName) {
    // Look for a result link containing the site name
    const links = await page.locator('a[href]').all()
    for (const link of links) {
      const href = await link.getAttribute('href').catch(() => '')
      const text = await link.textContent().catch(() => '')
      if (href && href.includes(siteName) && !href.includes('google')) {
        // Hover first out of curiosity
        const box = await link.boundingBox().catch(() => null)
        if (box) {
          await humanMove(page, box.x + box.width * 0.3, box.y + box.height * 0.5)
          await sleep(randFloat(300, 800))
          await humanClick(page, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 })
          clicked = true
          break
        }
      }
    }
  }

  if (!clicked) {
    // Click Nth organic result (skip ads)
    const results = await page.locator('h3').all()
    const target = results[resultIndex]
    if (target) {
      await humanCuriousHover(page, 'h3') // glance at first result
      await sleep(randFloat(300, 800))
      const box = await target.boundingBox().catch(() => null)
      if (box) {
        await humanMove(page, box.x + box.width * 0.3, box.y + box.height * 0.5)
        await sleep(randFloat(200, 600))
        await humanClick(page, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 })
      }
    }
  }

  await page.waitForLoadState('domcontentloaded').catch(() => {})
  await sleep(randFloat(1500, 3000))

  // 7. Brief read after arriving
  await humanIdle(page, randFloat(1000, 2500))
}

/**
 * Navigate to a page — always via Google search, never direct URL.
 * Use humanSearchAndGo for everything except google.com itself.
 */
export async function humanNavigate(page, url, opts = {}) {
  const { readAfter = true, searchQuery = null } = opts

  // If a search query is provided, use it. Otherwise derive one from the URL.
  if (searchQuery || !url.includes('google.com')) {
    const query = searchQuery || urlToSearchQuery(url)
    const siteName = extractSiteName(url)
    await humanSearchAndGo(page, query, { siteName, ...opts })
    return
  }

  // Only google.com itself gets a direct goto
  await sleep(randFloat(300, 1000))
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await sleep(randFloat(1000, 2500))
  if (readAfter) {
    await humanIdle(page, randFloat(1000, 3000))
  }
}

/** Turn a URL into a natural search query */
function urlToSearchQuery(url) {
  try {
    const u = new URL(url)
    // e.g. instagram.com → "instagram", youtube.com/watch?v=xyz → "youtube"
    const host = u.hostname.replace('www.', '').split('.')[0]
    const path = u.pathname.replace(/\//g, ' ').trim()
    return path ? `${host} ${path}` : host
  } catch {
    return url
  }
}

/** Extract site name from URL for result matching */
function extractSiteName(url) {
  try {
    return new URL(url).hostname.replace('www.', '').split('.')[0]
  } catch {
    return null
  }
}

export async function humanGoBack(page) {
  await sleep(randFloat(500, 1500))
  await page.goBack({ waitUntil: 'domcontentloaded' })
  await sleep(randFloat(800, 2000))
}

// ─── Form & keyboard ──────────────────────────────────────────────────────────

export async function humanTabToNext(page) {
  await sleep(randFloat(200, 600))
  await page.keyboard.press('Tab')
  await sleep(randFloat(100, 300))
}

export async function humanFillField(page, selector, value) {
  if (Math.random() < 0.1) {
    try {
      const label = page.locator(`label[for="${selector.replace('#', '')}"]`).first()
      if (await label.isVisible({ timeout: 500 })) {
        await humanClick(page, `label[for="${selector.replace('#', '')}"]`)
        await sleep(randFloat(100, 300))
      }
    } catch {}
  }
  await humanType(page, selector, value, { clearFirst: true })
}

export async function humanPressEnter(page) {
  await sleep(randFloat(100, 400))
  await page.keyboard.press('Enter')
  await sleep(randFloat(200, 600))
}

export async function humanShortcut(page, keys) {
  await sleep(randFloat(50, 200))
  await page.keyboard.press(keys)
  await sleep(randFloat(100, 300))
}

// ─── Session pacing ───────────────────────────────────────────────────────────

export async function humanPace(page) {
  const timeSinceLast = Date.now() - state.lastActionTime
  const minGap = 800 + state.actionsThisSession * 50
  const waitNeeded = Math.max(0, minGap - timeSinceLast)
  if (waitNeeded > 0) {
    await sleep(waitNeeded + gauss(0, 200))
    await humanIdle(page, waitNeeded * 0.3)
  }
  if (state.actionsThisSession > 0 && state.actionsThisSession % randInt(8, 15) === 0) {
    await humanIdle(page, randFloat(3000, 8000))
  }
}

export async function humanBetweenMessages(page, messageCount = 1) {
  const total = randFloat(30000, 90000) + messageCount * randFloat(5000, 15000)
  console.log(`[human] Waiting ${Math.round(total / 1000)}s before next message...`)
  const segments = randInt(3, 6)
  for (let i = 0; i < segments; i++) {
    await humanIdle(page, (total / segments) * randFloat(0.6, 1.2))
    if (Math.random() < 0.4) await humanScroll(page, randFloat(100, 300), Math.random() < 0.7 ? 'down' : 'up')
    if (Math.random() < 0.15) await humanGetDistracted(page)
  }
}

// ─── Social media flows ───────────────────────────────────────────────────────

export async function humanBrowseFeed(page, opts = {}) {
  const { duration = randFloat(30000, 120000) } = opts
  const end = Date.now() + duration
  await sleep(randFloat(1000, 3000))

  while (Date.now() < end) {
    const action = Math.random()
    if (action < 0.4) {
      await humanScroll(page, randFloat(200, 600), 'down')
      await sleep(randFloat(1000, 4000))
    } else if (action < 0.55) {
      const targets = ['img', 'a', '[role="button"]', 'video']
      await humanCuriousHover(page, targets[randInt(0, targets.length - 1)])
    } else if (action < 0.65) {
      await humanIdle(page, randFloat(2000, 6000))
    } else if (action < 0.75) {
      await humanDrift(page, gauss(0, 20), randFloat(30, 100))
    } else if (action < 0.82) {
      await humanScroll(page, randFloat(50, 200), 'up')
      await sleep(randFloat(500, 2000))
    } else if (action < 0.88) {
      await humanGetDistracted(page)
    } else {
      await sleep(randFloat(1000, 4000))
    }
  }
}

export async function humanViewProfile(page) {
  await sleep(randFloat(500, 1500))
  await humanReadPage(page, { maxScrolls: randInt(2, 5) })
  const images = await page.locator('img').all()
  const toHover = randInt(1, Math.min(3, images.length))
  for (let i = 0; i < toHover; i++) {
    try {
      const box = await images[randInt(0, images.length - 1)].boundingBox()
      if (box && box.width > 40) {
        await humanMove(page, box.x + box.width / 2, box.y + box.height / 2)
        await sleep(randFloat(500, 2000))
      }
    } catch {}
  }
  await humanIdle(page, randFloat(2000, 5000))
}

export async function humanPreSend(page, sendButtonSelector) {
  await sleep(randFloat(1000, 3000))
  await humanHesitate(page, sendButtonSelector)
  await sleep(randFloat(300, 1000))
}

// ─── Composite ────────────────────────────────────────────────────────────────

export async function humanWaitAndAct(page, selector, action, timeout = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const el = page.locator(selector).first()
      if (await el.isVisible({ timeout: 1000 }).catch(() => false)) {
        await sleep(randFloat(300, 800))
        await action(el)
        return
      }
    } catch {}
    await humanIdle(page, randFloat(500, 1500))
  }
  throw new Error(`humanWaitAndAct: "${selector}" not found after ${timeout}ms`)
}

export function humanResetSession() {
  state.sessionStart = Date.now()
  state.actionsThisSession = 0
  state.lastActionTime = Date.now()
  state.typingFatigue = 0
}

export async function humanWarmup(page) {
  humanResetSession()
  const vp = page.viewportSize()
  if (vp) { state.viewportWidth = vp.width; state.viewportHeight = vp.height }
  state.mouse = {
    x: vp ? randFloat(vp.width * 0.3, vp.width * 0.7) : 640,
    y: vp ? randFloat(vp.height * 0.3, vp.height * 0.7) : 400,
  }
  await page.mouse.move(state.mouse.x, state.mouse.y)
  await sleep(randFloat(500, 1500))
}
