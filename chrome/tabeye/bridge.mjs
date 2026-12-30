// TABEYE CDP bridge — makes the logged-in browser look like a Chrome debug port to Playwright
// (and therefore to chrome-mcp), by forwarding page-level CDP to the extension's chrome.debugger
// sessions and EMULATING the browser-level Target/Browser domain that chrome.debugger can't provide.
//
//   Playwright connectOverCDP(http://127.0.0.1:PORT)
//      -> GET /json/version          (browser info + webSocketDebuggerUrl)
//      -> WS  /devtools/browser/<id> (browser session: Target.*/Browser.* answered HERE)
//           flattened {sessionId,...} page commands  --> extension chrome.debugger.sendCommand
//           chrome.debugger.onEvent  <-- {sessionId, method, params}
//
//   Extension connects OUT to  ws://127.0.0.1:PORT/ext?token=...  (service workers can't listen).
//
// Run: PC_BRIDGE_PORT=9333 node --experimental-... bridge.mjs   (NODE_PATH points at playwright's ws)
// No module is imported that would spawn anything; it only ever talks to the extension that dials in.
import http from 'http';
import { WebSocketServer } from 'ws';
import fs from 'fs';
import path from 'path';

const PORT = Number(process.env.PC_BRIDGE_PORT || 9333);
const HERE = path.dirname(new URL(import.meta.url).pathname);
function tokenOf() {
  for (const p of [path.join(process.env.HOME, 'Library/Application Support/Media/.tabeye-svc/token'), path.join(HERE, 'token')]) {
    try { return fs.readFileSync(p, 'utf8').trim(); } catch (e) {}
  }
  return '';
}
const TOKEN = tokenOf();
const BID = 'tabeye-' + Math.random().toString(36).slice(2, 10);
const VERBOSE = /^(1|true)$/i.test(process.env.PC_BRIDGE_VERBOSE || '');
const log = (...a) => process.stderr.write('[bridge] ' + a.join(' ') + '\n');
process.on('uncaughtException', (e) => log('UNCAUGHT', e && e.stack || e));
process.on('unhandledRejection', (e) => log('UNHANDLED', e && e.stack || e));

// ---- state ----
let ext = null;                     // the extension's control WS
let extTargets = [];                // [{targetId, tabId, url, title, type, attached}]
const pendToExt = new Map();        // rid -> resolve   (commands we sent to the extension)
let ridN = 0;
const clients = new Set();          // Playwright browser-session sockets
// per browser-session: sessions map sessionId -> {targetId, tabId}
function nn() { return 'S' + (++ridN).toString(36) + Date.now().toString(36); }

function extCall(method, params, tabId) {
  return new Promise((resolve) => {
    if (!ext || ext.readyState !== 1) return resolve({ error: { message: 'extension not connected' } });
    const rid = ++ridN;
    pendToExt.set(rid, resolve);
    try { ext.send(JSON.stringify({ t: 'cmd', rid, tabId, method, params: params || {} })); if (VERBOSE) log('-> ext cmd', rid, tabId, method); }
    catch (e) { pendToExt.delete(rid); resolve({ error: { message: String(e) } }); }
    setTimeout(() => { if (pendToExt.delete(rid)) resolve({ error: { message: 'timeout' } }); }, 30000);
  });
}

// broadcast a target-level event to every browser session that has that target attached
function fanEvent(tabId, method, params) {
  for (const c of clients) {
    const sid = c._tabToSid && c._tabToSid.get(tabId);
    if (sid) send(c, { method, params, sessionId: sid });
  }
}
function send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) {} }

function targetInfo(t) {
  return { targetId: t.targetId, type: t.type || 'page', title: t.title || '', url: t.url || '', attached: true, canAccessOpener: false, browserContextId: 'default' };
}

// ---- the extension pushed a fresh target list: tell sessions about new/closed targets ----
// 2026-12-08 FDRC: Playwright assumes targetId == the page's main-frame id (true in real Chrome). The extension only knows tab
// numbers, so targets were 'T<tabId>' while every frame/context event said the real id -> Playwright's main frame never got its url
// or execution context -> page.title()/evaluate hung forever. Use the REAL id (Page.getFrameTree main frame) everywhere.
const realIds = new Map();                                   // tabId -> real Chrome target id
async function ensureRealId(t) {
  if (realIds.has(t.tabId)) { t.targetId = realIds.get(t.tabId); return t.targetId; }
  const r = await extCall('Page.getFrameTree', {}, t.tabId);
  const id = r && r.result && r.result.frameTree && r.result.frameTree.frame && r.result.frameTree.frame.id;
  if (id) { realIds.set(t.tabId, id); t.targetId = id; badTabs.delete(t.tabId); return t.targetId; }
  // 2026-12-08 FDRC (chrome-mcp hang #2, proven): a tab chrome.debugger cannot attach to (e.g. console.cloud.google.com answered
  // "Cannot access a chrome-extension:// URL of different extension") was still announced to Playwright; its page never initialised,
  // so every chrome-mcp call (get_tabs/get_text/screenshot) waited on it forever. Mark it undebuggable (keyed on its url, so it is
  // retried after it navigates) and never announce it.
  log('realId: tab', t.tabId, 'is NOT debuggable -> hidden from Playwright:', r && r.error ? JSON.stringify(r.error).slice(0, 160) : 'no frame tree');
  badTabs.set(t.tabId, t.url || '');
  return null;
}
const badTabs = new Map();                                   // tabId -> url at the time chrome.debugger refused it
function isBad(t) { return badTabs.has(t.tabId) && badTabs.get(t.tabId) === (t.url || ''); }
function onTargets(list) {
  list = (list || []).map(t => realIds.has(t.tabId) ? { ...t, targetId: realIds.get(t.tabId) } : t);
  for (const t of list) if (badTabs.has(t.tabId) && !isBad(t)) badTabs.delete(t.tabId);   // navigated -> retry it
  for (const t of list) if (t.type === 'page' && !realIds.has(t.tabId) && !isBad(t)) ensureRealId(t).then(() => { const x = extTargets.find(y => y.tabId === t.tabId); if (x) x.targetId = realIds.get(t.tabId) || x.targetId; });
  const old = new Map(extTargets.map(t => [t.targetId, t]));
  extTargets = list;
  const now = new Map(list.map(t => [t.targetId, t]));
  for (const c of clients) {
    if (!c._autoAttach) continue;
    // new targets -> attach
    for (const t of list) {
      if (t.type !== 'page') continue;
      if (![...(c._tabToSid || new Map())].some(([tab]) => tab === t.tabId)) attachTargetToClient(c, t);
    }
    // closed targets -> detach
    for (const [tid, t] of old) {
      if (!now.has(tid) && c._sidByTarget && c._sidByTarget.has(tid)) {
        const sid = c._sidByTarget.get(tid);
        send(c, { method: 'Target.detachedFromTarget', params: { sessionId: sid, targetId: tid } });
        send(c, { method: 'Target.targetDestroyed', params: { targetId: tid } });
        c._sidByTarget.delete(tid); if (t) c._tabToSid.delete(t.tabId); c._sidToTab.delete(sid);
      }
    }
  }
}

async function attachTargetToClient(c, t) {
  if (!c._tabToSid) { c._tabToSid = new Map(); c._sidToTab = new Map(); c._sidByTarget = new Map(); }
  if (c._tabToSid.has(t.tabId)) return;
  const sid = nn();
  if (isBad(t)) return;
  c._tabToSid.set(t.tabId, sid); c._sidToTab.set(sid, t.tabId);
  if (!(await ensureRealId(t))) { c._tabToSid.delete(t.tabId); c._sidToTab.delete(sid); return; }   // undebuggable: never announce
  c._sidByTarget.set(t.targetId, sid);
  // 2026-12-08 FDRC: announcing the page used to WAIT for the extension's __attach reply; when that reply never came, Playwright
  // (chrome-mcp) saw 0 pages and every chrome-mcp call hung. Announce first; attach in the background (bridgeCmd also attaches
  // on the first real command, so nothing depends on this finishing first).
  send(c, { method: 'Target.attachedToTarget', params: { sessionId: sid, targetInfo: targetInfo(t), waitingForDebugger: false } });
  extCall('__attach', {}, t.tabId).then(r => { if (r && r.error) log('__attach', t.tabId, 'error:', r.error.message); });
}

// ---- handle a CDP message from a Playwright browser session ----
async function onBrowserMsg(c, msg) {
  const { id, method, params, sessionId } = msg;
  if (VERBOSE) log('<<', (sessionId ? 'sess ' : 'browser '), method, JSON.stringify(params || {}).slice(0, 120));
  const reply = (result, error) => send(c, error ? { id, error, sessionId } : { id, result: result || {}, sessionId });

  // ===== flattened page-session command -> forward to the extension's chrome.debugger =====
  if (sessionId) {
    const tabId = c._sidToTab && c._sidToTab.get(sessionId);
    if (tabId === undefined) return reply(null, { code: -32602, message: 'no such session ' + sessionId });
    // a few session-level Target methods must be answered by us, not chrome.debugger
    if (method === 'Target.setAutoAttach') return reply({});       // child/OOPIF auto-attach: no-op for v1
    if (method === 'Target.getTargetInfo') { const t = extTargets.find(x => x.tabId === tabId); return reply({ targetInfo: targetInfo(t || { targetId: 'T' + tabId, tabId }) }); }
    // 2026-12-08 FDRC (chrome-mcp hang, proven: Playwright got 0 Runtime.executionContextCreated): TABEYE's extension already did
    // Runtime.enable on this tab for its own logging, so Chrome treats Playwright's Runtime.enable as a no-op and never re-announces
    // the existing execution contexts -> Playwright never gets the main world -> never exposes the page -> every call hangs.
    // Fix: Runtime.disable first, then Runtime.enable -> Chrome re-emits executionContextCreated for every live context (forwarded to
    // Playwright as normal events). The extension's own logging is re-enabled by the same call.
    if (method === 'Runtime.enable') { await extCall('Runtime.disable', {}, tabId); }
    const r = await extCall(method, params, tabId);
    if (r && r.error) return reply(null, { code: -32000, message: String(r.error.message || r.error) });
    return reply(r && r.result !== undefined ? r.result : (r || {}));
  }

  // ===== browser-level: we emulate Target.* and Browser.* ourselves =====
  switch (method) {
    case 'Browser.getVersion':
      return reply({ protocolVersion: '1.3', product: 'Chrome/127.0.0.0', revision: '@tabeye', userAgent: 'Mozilla/5.0 TABEYE', jsVersion: '12.7' });
    case 'Browser.setDownloadBehavior': case 'Browser.getWindowForTarget': case 'Browser.getWindowBounds':
      return reply({ windowId: 1, bounds: {} });
    case 'Target.getBrowserContexts': return reply({ browserContextIds: [] });
    case 'Target.setDiscoverTargets': {
      reply({});
      for (const t of extTargets) if (t.type === 'page') send(c, { method: 'Target.targetCreated', params: { targetInfo: targetInfo(t) } });
      return;
    }
    case 'Target.getTargets':
      return reply({ targetInfos: extTargets.filter(t => t.type === 'page').map(targetInfo) });
    case 'Target.setAutoAttach': {
      c._autoAttach = !!params.autoAttach;
      reply({});
      if (c._autoAttach) for (const t of extTargets) if (t.type === 'page') await attachTargetToClient(c, t);
      return;
    }
    case 'Target.attachToTarget': {
      const t = extTargets.find(x => x.targetId === params.targetId);
      if (!t) return reply(null, { code: -32602, message: 'no target' });
      await attachTargetToClient(c, t);
      return reply({ sessionId: c._tabToSid.get(t.tabId) });
    }
    case 'Target.detachFromTarget': {
      const sid = params.sessionId; const tab = c._sidToTab && c._sidToTab.get(sid);
      if (tab !== undefined) { c._sidToTab.delete(sid); c._tabToSid.delete(tab); }
      return reply({});
    }
    case 'Target.getTargetInfo': {
      if (!params || !params.targetId)   // no id = the browser's own target
        return reply({ targetInfo: { targetId: BID, type: 'browser', title: 'TABEYE', url: '', attached: true, canAccessOpener: false } });
      const t = extTargets.find(x => x.targetId === params.targetId);
      return reply({ targetInfo: t ? targetInfo(t) : { targetId: params.targetId, type: 'page', title: '', url: '', attached: true } });
    }
    case 'Target.createTarget': {
      const r = await extCall('__newtab', { url: params.url || 'about:blank' });
      if (r && r.error) return reply(null, { code: -32000, message: String(r.error.message || r.error) });
      // 2026-12-08: return the REAL target id (same rule as attach) and announce the new page under it, or Playwright's
      // newPage() waits for a target it never sees ("Cannot read properties of undefined (reading '_page')").
      const fake = r.result && r.result.targetId; const tabId = fake && Number(String(fake).replace(/^T/, ''));
      if (!tabId) return reply({ targetId: fake });
      const t = extTargets.find(x => x.tabId === tabId) || { tabId, targetId: fake, url: params.url || 'about:blank', title: '', type: 'page' };
      if (!extTargets.includes(t)) extTargets.push(t);
      await ensureRealId(t);
      for (const cl of clients) if (cl._autoAttach) await attachTargetToClient(cl, t);
      return reply({ targetId: t.targetId });
    }
    case 'Target.closeTarget': {
      const t = extTargets.find(x => x.targetId === params.targetId);
      if (t) await extCall('__closetab', {}, t.tabId);
      return reply({ success: true });
    }
    case 'Target.activateTarget': {
      const t = extTargets.find(x => x.targetId === params.targetId);
      if (t) await extCall('__activate', {}, t.tabId);
      return reply({});
    }
    default:
      return reply({});   // tolerate unknown browser-level calls
  }
}

// ---- HTTP: discovery endpoints ----
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  u.pathname = u.pathname.replace(/\/+$/, '') || '/';   // Playwright requests /json/version/ (trailing slash)
  const j = (o) => { const b = JSON.stringify(o); res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };
  if (u.pathname === '/json/version') {
    return j({ Browser: 'Chrome/127.0.0.0', 'Protocol-Version': '1.3', 'User-Agent': 'Mozilla/5.0 TABEYE', 'V8-Version': '12.7', 'WebKit-Version': '537.36', webSocketDebuggerUrl: `ws://127.0.0.1:${PORT}/devtools/browser/${BID}` });
  }
  if (u.pathname === '/json' || u.pathname === '/json/list') {
    return j(extTargets.filter(t => t.type === 'page').map(t => ({ id: t.targetId, type: 'page', title: t.title || '', url: t.url || '', webSocketDebuggerUrl: `ws://127.0.0.1:${PORT}/devtools/page/${t.targetId}`, devtoolsFrontendUrl: '' })));
  }
  if (u.pathname === '/health') return j({ ext: !!(ext && ext.readyState === 1), targets: extTargets.length, clients: clients.size, port: PORT });
  res.writeHead(404); res.end();
});

const wss = new WebSocketServer({ noServer: true });
srv.on('upgrade', (req, sock, head) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/ext') {
    if (TOKEN && u.searchParams.get('token') !== TOKEN) { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, (ws) => {
      if (ext && ext.readyState === 1) try { ext.close(); } catch (e) {}
      ext = ws; log('extension connected');
      ws.on('message', (d) => { let m; try { m = JSON.parse(d); } catch (e) { log('ext msg not JSON', String(d).slice(0,80)); return; }
        if (VERBOSE && m.t !== 'event') log('<- ext', m.t, m.rid || '', m.error ? JSON.stringify(m.error).slice(0,120) : '');
        if (m.t === 'targets') onTargets(m.list || []);
        else if (m.t === 'event') fanEvent(m.tabId, m.method, m.params);
        else if (m.t === 'result') { const r = pendToExt.get(m.rid); if (r) { pendToExt.delete(m.rid); r({ result: m.result, error: m.error }); } }
      });
      ws.on('close', () => { if (ext === ws) ext = null; log('extension disconnected'); });
    });
    return;
  }
  if (u.pathname.startsWith('/devtools/browser/') || u.pathname.startsWith('/devtools/page/')) {
    wss.handleUpgrade(req, sock, head, (ws) => {
      clients.add(ws); log('playwright client connected', u.pathname);
      ws.on('message', (d) => { let m; try { m = JSON.parse(d); } catch (e) { return; } Promise.resolve().then(() => onBrowserMsg(ws, m)).catch(e => log('msgErr', m && m.method, e && e.message)); });
      ws.on('close', () => { clients.delete(ws); });
      ws.on('error', () => { clients.delete(ws); });
    });
    return;
  }
  sock.destroy();
});

srv.listen(PORT, '127.0.0.1', () => log('listening on 127.0.0.1:' + PORT, 'token', TOKEN ? 'set' : 'MISSING'));
