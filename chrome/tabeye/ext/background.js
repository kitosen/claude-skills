// Service worker = a dumb, permanent pipe. Everything smart (config, live hooks, commands, the reader)
// lives in the local collector's files, so behaviour changes without ever reloading this extension.
importScripts('const.js'); // defines self.TPM = { port, token }
const BASE = 'http://127.0.0.1:' + TPM.port;
const H = { 'X-T': TPM.token, 'Content-Type': 'application/json' };

const DEF = {
  attach: true,                                   // attach DevTools to tabs automatically
  attachMatch: ['http://', 'https://'],
  attachExclude: ['chrome://', 'chrome-extension://', 'devtools://', 'https://chromewebstore.google.com', 'http://localhost:7341', 'http://127.0.0.1:7341'],
  autoAttachFrames: true,                         // follow cross-origin iframes (their own network/console)
  webRequest: 'errors',                           // 'all' | 'errors' (errors, redirects, >=400, private IPs) | 'off'
  webNav: true,
  cdpAll: false,                                  // record every other DevTools event raw (very noisy)
  headers: ['location', 'x-frame-options', 'content-security-policy', 'alt-svc', 'server', 'content-type', 'www-authenticate', 'retry-after', 'via', 'cf-ray', 'x-cache'],
  bodyMatch: [], bodyMaxBytes: 65536,             // capture response bodies for URLs containing these
  wsFullMatch: [], wsSampleBytes: 24,             // full WS payload capture for URLs containing these
  shedWsBytesPerSec: 2000000, shedWsSecs: 3,      // auto-detach DevTools from a tab streaming heavy WS (protects smoothness)
  consoleArgMax: 600, maxQueue: 20000,
  bridge: false,                                  // false | port number: expose the logged-in browser as a CDP port for Playwright/chrome-mcp
};
let cfg = Object.assign({}, DEF);
const q = [];
function rec(k, o) { const r = Object.assign({ ts: Date.now(), k }, o); q.push(r); if (q.length > cfg.maxQueue) q.splice(0, q.length - cfg.maxQueue); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- flush to collector ----------
let flushing = false;
async function flush() {
  flushWsAll();
  if (flushing || !q.length) return; flushing = true;
  const batch = q.splice(0, 3000);
  try { const r = await fetch(BASE + '/ingest', { method: 'POST', headers: H, body: JSON.stringify(batch) }); if (!r.ok) throw new Error('ingest ' + r.status); }
  catch (e) { q.unshift(...batch); if (q.length > cfg.maxQueue) q.splice(0, q.length - cfg.maxQueue); }
  flushing = false;
}
setInterval(flush, 1000);

// ---------- config + live hooks ----------
let hooksSrc = '';
async function loadCfg() {
  try { const r = await fetch(BASE + '/config', { headers: H }); if (r.ok) cfg = Object.assign({}, DEF, await r.json()); } catch (e) {}
  if (cfg.bridge) connectBridge(); else if (bridgeWs) { try { bridgeWs.close(); } catch (e) {} bridgeWs = null; bridgeOn = false; }
  try {
    const r = await fetch(BASE + '/hooks', { headers: H });
    if (r.ok) { const t = await r.text(); if (t !== hooksSrc) { hooksSrc = t; rec('hook.reload', { len: t.length }); for (const k of sess.keys()) injectHooks(keyToTarget(k)); } }
  } catch (e) {}
}
setInterval(loadCfg, 10000);

// ---------- DevTools sessions ----------
const sess = new Map();        // key "tab:session" -> { hookId }
const shed = new Map();        // tabId -> origin it was shed on (don't re-attach until origin changes)
let userCanceledAt = 0;
const tkey = t => t.tabId + ':' + (t.sessionId || '');
const keyToTarget = k => { const [a, b] = k.split(':'); return b ? { tabId: +a, sessionId: b } : { tabId: +a }; };
const send = (t, m, p) => chrome.debugger.sendCommand(t, m, p || {});
const origin = u => { try { return new URL(u).origin; } catch (e) { return ''; } };

function eligible(url) {
  if (!url) return false;
  if (!cfg.attachMatch.some(p => url.startsWith(p))) return false;
  if (cfg.attachExclude.some(p => url.startsWith(p) || url.includes(p))) return false;
  return true;
}
async function ensureAttach(tabId, url, force) {
  if (sess.has(tabId + ':')) return;
  if (!force) {
    if (!cfg.attach || !eligible(url)) return;
    if (userCanceledAt) return;                    // user clicked Cancel on the debugging bar → respect it until browser restart
    if (shed.has(tabId)) { if (shed.get(tabId) === origin(url)) return; shed.delete(tabId); }
  }
  sess.set(tabId + ':', {});
  try { await chrome.debugger.attach({ tabId }, '1.3'); }
  catch (e) {
    if (!String(e).includes('Already attached')) { sess.delete(tabId + ':'); rec('dbg.attachFail', { tab: tabId, url, err: String(e).slice(0, 200) }); return; }
  }
  await setupSession({ tabId });
  rec('dbg.attached', { tab: tabId, url });
}
async function setupSession(t, type) {
  // type: undefined = the tab itself; 'iframe'/'page' = a frame target; anything else = a worker (no Page domain)
  const isPage = !type || type === 'page' || type === 'iframe';
  const st = sess.get(tkey(t)); if (st) st.isPage = isPage;
  const en = async (m, p) => { try { await send(t, m, p); } catch (e) {} };
  await en('Network.enable', { maxPostDataSize: 4096 });
  await en('Runtime.enable'); await en('Log.enable');
  if (isPage) {
    await en('Page.enable'); await en('Security.enable'); await en('Audits.enable');
    await en('Page.setLifecycleEventsEnabled', { enabled: true });
  }
  if (cfg.autoAttachFrames && isPage) await en('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  if (hooksSrc && isPage) await injectHooks(t);
}
async function injectHooks(t) {
  const st = sess.get(tkey(t)); if (!st || !hooksSrc || st.isPage === false) return;
  try {
    if (st.hookId) { try { await send(t, 'Page.removeScriptToEvaluateOnNewDocument', { identifier: st.hookId }); } catch (e) {} }
    const r = await send(t, 'Page.addScriptToEvaluateOnNewDocument', { source: hooksSrc });
    st.hookId = r && r.identifier;
    await send(t, 'Runtime.evaluate', { expression: hooksSrc });
  } catch (e) { if (!/wasn't found/.test(String(e))) rec('hook.err', { tab: t.tabId, err: String(e).slice(0, 200) }); }
}
async function shedTab(tabId, why) {
  const url = (await chrome.tabs.get(tabId).catch(() => ({}))).url || '';
  shed.set(tabId, origin(url));
  for (const k of [...sess.keys()]) if (k.startsWith(tabId + ':')) sess.delete(k);
  try { await chrome.debugger.detach({ tabId }); } catch (e) {}
  rec('dbg.shed', { tab: tabId, url, why });
}

// ---------- event recording ----------
const reqUrl = new Map();
const wsAgg = new Map();   // requestId -> aggregate for the current second
function pickH(h) { if (!h) return undefined; const o = {}; for (const k in h) { const lk = k.toLowerCase(); if (cfg.headers.includes(lk)) o[lk] = String(h[k]).slice(0, 300); } return Object.keys(o).length ? o : undefined; }
function pickHArr(a) { if (!a) return undefined; const o = {}; for (const x of a) { const lk = x.name.toLowerCase(); if (cfg.headers.includes(lk)) o[lk] = String(x.value || '').slice(0, 300); } return Object.keys(o).length ? o : undefined; }
function stackTop(st) { if (!st || !st.callFrames) return undefined; return st.callFrames.slice(0, 3).map(f => (f.functionName || '?') + '@' + String(f.url || '').slice(-60) + ':' + f.lineNumber).join(' < '); }
const isPriv = ip => !!ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(ip);

function wsFrame(base, p, out) {
  let a = wsAgg.get(p.requestId);
  if (!a) { a = { url: '(opened before attach)', tab: base.tab, sec: 0, in: 0, out: 0, ib: 0, ob: 0, samp: null, heavy: 0 }; wsAgg.set(p.requestId, a); }
  const r = p.response || {}; const len = (r.payloadData || '').length; const s = Math.floor(Date.now() / 1000);
  if (a.sec !== s) { flushWs(p.requestId); a.sec = s; }
  if (out) { a.out++; a.ob += len; } else { a.in++; a.ib += len; }
  if (!a.samp && r.opcode === 2 && !out) a.samp = String(r.payloadData || '').slice(0, Math.ceil(cfg.wsSampleBytes * 4 / 3) + 4);
  if (cfg.wsFullMatch.some(m => a.url.includes(m))) rec('ws.frame', Object.assign({}, base, { id: p.requestId, out, op: r.opcode, len, data: String(r.payloadData || '').slice(0, 4000) }));
}
function flushWs(id, final) {
  const a = wsAgg.get(id); if (!a) return;
  if (a.in || a.out) {
    rec('ws.sec', { tab: a.tab, id, url: a.url, sec: a.sec, in: a.in, out: a.out, ib: a.ib, ob: a.ob, samp: a.samp || undefined });
    const bps = (a.ib + a.ob) * 3 / 4;
    a.heavy = bps > cfg.shedWsBytesPerSec ? a.heavy + 1 : 0;
    if (a.heavy >= cfg.shedWsSecs && sess.has(a.tab + ':')) shedTab(a.tab, 'heavy websocket ' + Math.round(bps / 1000) + 'KB/s ' + a.url.slice(0, 80));
  }
  a.in = a.out = a.ib = a.ob = 0; a.samp = null;
  if (final) wsAgg.delete(id);
}
function flushWsAll() { const s = Math.floor(Date.now() / 1000); for (const [id, a] of wsAgg) if (a.sec < s) flushWs(id); }

function consoleRec(base, p) {
  const args = p.args || [];
  if (args[0] && args[0].value === '__tpmh') {
    let o; try { o = JSON.parse(args[1] && args[1].value); } catch (e) { o = { raw: String(args[1] && args[1].value).slice(0, 500) }; }
    rec('hook', Object.assign({}, base, { o })); return;
  }
  const text = args.map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ').slice(0, cfg.consoleArgMax);
  rec('con', Object.assign({}, base, { lvl: p.type, text, stack: stackTop(p.stackTrace) }));
}
async function maybeBody(src, p) {
  const url = reqUrl.get(p.requestId); if (!url || !cfg.bodyMatch.some(m => url.includes(m))) return;
  try { const r = await send(src, 'Network.getResponseBody', { requestId: p.requestId }); let b = r.body || ''; if (r.base64Encoded) b = '[b64]' + b; rec('net.body', { tab: src.tabId, id: p.requestId, url, body: b.slice(0, cfg.bodyMaxBytes) }); } catch (e) {}
}

chrome.debugger.onEvent.addListener((src, method, p) => { try { bridgeForward(src.tabId, method, p || {}); } catch (e) {} try { handle(src, method, p || {}); } catch (e) {} });
function handle(src, method, p) {
  const base = { tab: src.tabId }; if (src.sessionId) base.sid = src.sessionId.slice(0, 8);
  switch (method) {
    case 'Network.requestWillBeSent': {
      const r = p.request || {}; reqUrl.set(p.requestId, r.url); if (reqUrl.size > 8000) reqUrl.delete(reqUrl.keys().next().value);
      const o = Object.assign({}, base, { id: p.requestId, url: String(r.url).slice(0, 500), m: r.method, type: p.type, frame: p.frameId, init: p.initiator && p.initiator.type });
      if (p.redirectResponse) o.redir = { s: p.redirectResponse.status, ip: p.redirectResponse.remoteIPAddress, proto: p.redirectResponse.protocol };
      rec('net.req', o); break;
    }
    case 'Network.responseReceived': {
      const r = p.response || {};
      rec('net.res', Object.assign({}, base, { id: p.requestId, url: String(r.url).slice(0, 500), s: r.status, ip: r.remoteIPAddress, port: r.remotePort, proto: r.protocol, mime: r.mimeType, type: p.type, cache: (r.fromDiskCache || r.fromServiceWorker || r.fromPrefetchCache) || undefined, sec: r.securityState, h: pickH(r.headers) }));
      break;
    }
    case 'Network.loadingFailed':
      rec('net.fail', Object.assign({}, base, { id: p.requestId, url: reqUrl.get(p.requestId), type: p.type, err: p.errorText, blocked: p.blockedReason, cors: p.corsErrorStatus && p.corsErrorStatus.corsError, canceled: p.canceled || undefined }));
      break;
    case 'Network.loadingFinished': if (cfg.bodyMatch.length) maybeBody(src, p); break;
    case 'Network.webSocketCreated':
      rec('ws.open', Object.assign({}, base, { id: p.requestId, url: p.url }));
      wsAgg.set(p.requestId, { url: String(p.url), tab: src.tabId, sec: 0, in: 0, out: 0, ib: 0, ob: 0, samp: null, heavy: 0 }); break;
    case 'Network.webSocketHandshakeResponseReceived': rec('ws.hs', Object.assign({}, base, { id: p.requestId, s: p.response && p.response.status })); break;
    case 'Network.webSocketClosed': flushWs(p.requestId, true); rec('ws.close', Object.assign({}, base, { id: p.requestId })); break;
    case 'Network.webSocketFrameError': rec('ws.err', Object.assign({}, base, { id: p.requestId, err: p.errorMessage })); break;
    case 'Network.webSocketFrameSent': wsFrame(base, p, true); break;
    case 'Network.webSocketFrameReceived': wsFrame(base, p, false); break;
    case 'Runtime.consoleAPICalled': consoleRec(base, p); break;
    case 'Runtime.exceptionThrown': {
      const d = p.exceptionDetails || {};
      rec('js.exc', Object.assign({}, base, { text: String((d.exception && d.exception.description) || d.text || '').slice(0, 800), url: d.url, line: d.lineNumber, col: d.columnNumber, stack: stackTop(d.stackTrace) })); break;
    }
    case 'Log.entryAdded': { const e = p.entry || {}; rec('log', Object.assign({}, base, { src: e.source, lvl: e.level, text: String(e.text || '').slice(0, 800), url: e.url })); break; }
    case 'Audits.issueAdded': { const i = p.issue || {}; rec('issue', Object.assign({}, base, { code: i.code, d: JSON.stringify(i.details || {}).slice(0, 1500) })); break; }
    case 'Page.frameNavigated': { const f = p.frame || {}; rec('page.nav', Object.assign({}, base, { frame: f.id, parent: f.parentId, url: String(f.url || '') + (f.urlFragment || ''), main: !f.parentId })); break; }
    case 'Page.lifecycleEvent': if (['init', 'DOMContentLoaded', 'load', 'networkIdle', 'firstContentfulPaint'].includes(p.name)) rec('page.life', Object.assign({}, base, { frame: p.frameId, name: p.name })); break;
    case 'Page.javascriptDialogOpening': rec('page.dialog', Object.assign({}, base, { type: p.type, msg: String(p.message || '').slice(0, 300) })); break;
    case 'Page.navigatedWithinDocument': rec('page.navsame', Object.assign({}, base, { url: p.url })); break;
    case 'Inspector.targetCrashed': rec('tab.crash', base); break;
    case 'Security.visibleSecurityStateChanged': { const v = p.visibleSecurityState || {}; rec('sec', Object.assign({}, base, { state: v.securityState, issues: (v.securityStateIssueIds || []).join(',') || undefined })); break; }
    case 'Target.attachedToTarget': {
      const ti = p.targetInfo || {};
      rec('tgt.attach', Object.assign({}, base, { child: String(p.sessionId || '').slice(0, 8), type: ti.type, url: ti.url }));
      const child = { tabId: src.tabId, sessionId: p.sessionId }; sess.set(tkey(child), {}); setupSession(child, ti.type); break;
    }
    case 'Target.detachedFromTarget': sess.delete(src.tabId + ':' + p.sessionId); rec('tgt.detach', Object.assign({}, base, { child: String(p.sessionId || '').slice(0, 8) })); break;
    default:
      if (cfg.cdpAll && !/dataReceived|ExtraInfo|resourceChangedPriority/.test(method)) rec('cdp', Object.assign({}, base, { m: method, p: JSON.stringify(p).slice(0, 1000) }));
  }
}
chrome.debugger.onDetach.addListener((src, reason) => {
  for (const k of [...sess.keys()]) if (k.startsWith(src.tabId + ':')) sess.delete(k);
  rec('dbg.detach', { tab: src.tabId, reason });
  if (reason === 'canceled_by_user') userCanceledAt = Date.now();
});

// ---------- browser-level fallbacks (no DevTools needed) ----------
const WR = { urls: ['<all_urls>'] };
chrome.webRequest.onCompleted.addListener(d => {
  if (cfg.webRequest === 'off') return;
  if (cfg.webRequest === 'all' || d.statusCode >= 400 || isPriv(d.ip))
    rec('wr.done', { tab: d.tabId, frame: d.frameId, url: String(d.url).slice(0, 500), m: d.method, type: d.type, s: d.statusCode, ip: d.ip, cache: d.fromCache || undefined, h: pickHArr(d.responseHeaders) });
}, WR, ['responseHeaders']);
chrome.webRequest.onErrorOccurred.addListener(d => {
  if (cfg.webRequest === 'off') return;
  rec('wr.err', { tab: d.tabId, frame: d.frameId, url: String(d.url).slice(0, 500), m: d.method, type: d.type, err: d.error, ip: d.ip });
}, WR);
chrome.webRequest.onBeforeRedirect.addListener(d => {
  if (cfg.webRequest === 'off') return;
  rec('wr.redir', { tab: d.tabId, url: String(d.url).slice(0, 500), to: String(d.redirectUrl).slice(0, 500), s: d.statusCode, ip: d.ip });
}, WR);
for (const e of ['onBeforeNavigate', 'onCommitted', 'onCompleted', 'onErrorOccurred', 'onHistoryStateUpdated', 'onCreatedNavigationTarget']) {
  chrome.webNavigation[e].addListener(d => {
    if (!cfg.webNav) return;
    rec('nav.' + e.slice(2).toLowerCase(), { tab: d.tabId, frame: d.frameId, url: String(d.url || '').slice(0, 500), err: d.error, tt: d.transitionType, tq: (d.transitionQualifiers && d.transitionQualifiers.join(',')) || undefined, src: d.sourceTabId });
  });
}
chrome.tabs.onUpdated.addListener((id, ch, t) => {
  const o = {}; for (const k of ['url', 'title', 'status', 'discarded', 'audible', 'frozen']) if (k in ch) o[k] = ch[k];
  rec('tab.upd', Object.assign({ tab: id, win: t.windowId }, o));
  if (t.url) ensureAttach(id, t.url);
});
chrome.tabs.onCreated.addListener(t => rec('tab.new', { tab: t.id, url: t.pendingUrl || t.url, opener: t.openerTabId }));
chrome.tabs.onRemoved.addListener(id => { rec('tab.close', { tab: id }); for (const k of [...sess.keys()]) if (k.startsWith(id + ':')) sess.delete(k); shed.delete(id); });
chrome.tabs.onActivated.addListener(i => rec('tab.focus', { tab: i.tabId, win: i.windowId }));
chrome.runtime.onMessage.addListener((m, sender) => {
  if (m && m.t === 'page' && Array.isArray(m.recs)) for (const r of m.recs) { r.tab = sender.tab && sender.tab.id; r.frame = sender.frameId; r.k = 'pg.' + (r.k || 'x'); q.push(r); }
});

// ---------- commands from the collector (I drive any tab from disk) ----------
async function resolveTab(sel) {
  if (sel === undefined || sel === null || sel === '') { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return t; }
  const tabs = await chrome.tabs.query({});
  if (/^\d+$/.test(String(sel))) return tabs.find(t => t.id === +sel);
  const s = String(sel).toLowerCase(), hit = t => String(t.url || '').toLowerCase().includes(s) || String(t.title || '').toLowerCase().includes(s);
  return tabs.find(t => t.active && hit(t)) || tabs.find(hit);
}
async function handleCmd(c) {
  const out = { id: c.id, ok: true };
  try {
    if (c.op === 'tabs') out.tabs = (await chrome.tabs.query({})).map(t => ({ id: t.id, url: t.url, title: t.title, active: t.active, win: t.windowId, attached: sess.has(t.id + ':'), shed: shed.has(t.id) || undefined }));
    else if (c.op === 'config') { await loadCfg(); out.cfg = cfg; }
    else {
      const t = await resolveTab(c.tab); if (!t) throw new Error('no tab matches ' + c.tab);
      out.tab = { id: t.id, url: t.url, title: t.title };
      const tgt = { tabId: t.id };
      if (c.op === 'detach') { try { await chrome.debugger.detach(tgt); } catch (e) {} for (const k of [...sess.keys()]) if (k.startsWith(t.id + ':')) sess.delete(k); }
      else {
        shed.delete(t.id); await ensureAttach(t.id, t.url, true);
        if (c.op === 'attach') {}
        else if (c.op === 'eval') {
          const r = await send(tgt, 'Runtime.evaluate', { expression: c.expr, returnByValue: true, awaitPromise: !!c.await, timeout: 15000 });
          out.result = r.result && ('value' in r.result ? r.result.value : r.result.description);
          if (r.exceptionDetails) { out.ok = false; out.err = (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text; }
        }
        else if (c.op === 'shot') { const r = await send(tgt, 'Page.captureScreenshot', { format: 'jpeg', quality: c.q || 70 }); out.jpeg = r.data; }
        else if (c.op === 'cdp') out.result = await send(tgt, c.method, c.params || {});
        else throw new Error('unknown op ' + c.op);
      }
    }
  } catch (e) { out.ok = false; out.err = String((e && e.message) || e).slice(0, 500); }
  try { await fetch(BASE + '/result', { method: 'POST', headers: H, body: JSON.stringify(out) }); } catch (e) {}
}
let polling = false;
async function cmdLoop() {
  if (polling) return; polling = true;
  while (true) {
    try { const r = await fetch(BASE + '/cmd?wait=25', { headers: H }); if (r.ok) { for (const c of await r.json()) handleCmd(c); } else await sleep(2000); }
    catch (e) { await sleep(3000); }
  }
}

// ---------- CDP BRIDGE RELAY (off unless cfg.bridge is a port) ----------
// Dial OUT to the local bridge; forward page-level CDP to/from chrome.debugger so Playwright
// (chrome-mcp) drives the real logged-in tabs. All browser-level Target/Browser is faked by the bridge.
let bridgeWs = null, bridgeConnecting = false, bridgeOn = false;
function bridgeSend(o) { try { if (bridgeWs && bridgeWs.readyState === 1) bridgeWs.send(JSON.stringify(o)); } catch (e) {} }
async function pushTargets() {
  if (!bridgeWs || bridgeWs.readyState !== 1) return;
  const tabs = await chrome.tabs.query({});
  bridgeSend({ t: 'targets', list: tabs.filter(t => /^https?:|^file:|^about:/.test(t.url || '')).map(t => ({ targetId: 'T' + t.id, tabId: t.id, url: t.url || '', title: t.title || '', type: 'page' })) });
}
function bridgeForward(tabId, method, params) { if (bridgeOn && bridgeWs && bridgeWs.readyState === 1) bridgeSend({ t: 'event', tabId, method, params }); }
async function bridgeCmd(m) {
  const done = (result, error) => bridgeSend({ t: 'result', rid: m.rid, result, error });
  try {
    if (m.method === '__attach') { const tb = await chrome.tabs.get(m.tabId); await ensureAttach(m.tabId, tb.url, true); return done({}); }
    if (m.method === '__newtab') { const tb = await chrome.tabs.create({ url: m.params.url || 'about:blank', active: false }); return done({ targetId: 'T' + tb.id }); }
    if (m.method === '__closetab') { await chrome.tabs.remove(m.tabId); return done({}); }
    if (m.method === '__activate') { await chrome.tabs.update(m.tabId, { active: true }); return done({}); }
    // generic page-level CDP -> the tab's chrome.debugger session (attach first if needed)
    if (!sess.has(m.tabId + ':')) { const tb = await chrome.tabs.get(m.tabId).catch(() => null); if (tb) await ensureAttach(m.tabId, tb.url, true); }
    const r = await chrome.debugger.sendCommand({ tabId: m.tabId }, m.method, m.params || {});
    done(r || {});
  } catch (e) { done(undefined, { message: String((e && e.message) || e).slice(0, 300) }); }
}
function connectBridge() {
  const port = cfg.bridge; if (!port || bridgeConnecting || (bridgeWs && bridgeWs.readyState <= 1)) return;
  bridgeConnecting = true;
  let ws; try { ws = new WebSocket('ws://127.0.0.1:' + port + '/ext?token=' + encodeURIComponent(TPM.token)); } catch (e) { bridgeConnecting = false; return; }
  bridgeWs = ws;
  ws.onopen = () => { bridgeConnecting = false; bridgeOn = true; rec('bridge.up', { port }); pushTargets(); };
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.t === 'cmd') bridgeCmd(m); };
  ws.onclose = () => { bridgeConnecting = false; bridgeOn = false; if (bridgeWs === ws) bridgeWs = null; };
  ws.onerror = () => { bridgeConnecting = false; };
}
chrome.tabs.onUpdated.addListener(() => { if (bridgeOn) pushTargets(); });
chrome.tabs.onCreated.addListener(() => { if (bridgeOn) pushTargets(); });
chrome.tabs.onRemoved.addListener(() => { if (bridgeOn) pushTargets(); });

// ---------- startup / keep-alive ----------
async function boot() {
  await loadCfg();
  rec('boot', { v: chrome.runtime.getManifest().version });
  for (const t of await chrome.tabs.query({})) if (t.url) ensureAttach(t.id, t.url);
  cmdLoop();
}
chrome.alarms.create('tpm', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => { loadCfg(); flush(); cmdLoop(); });
chrome.runtime.onStartup.addListener(boot);
chrome.runtime.onInstalled.addListener(boot);
boot();
