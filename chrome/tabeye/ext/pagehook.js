// Runs inside every page (MAIN world) at document_start. Records what only the page can see:
// user actions (never typed characters in fields, never passwords), visibility, media stalls,
// CSP violations, resource/script errors, long tasks, and cheap WebSocket counters.
// Hands records to content.js via a DOM CustomEvent (no network, no globals beyond a guard).
(() => {
  if (window.__tpmPg) return; window.__tpmPg = 1;
  const EV = '__tpm_r';
  let buf = [], tmr = null;
  function out(k, o) {
    try {
      o = o || {}; o.k = k; o.ts = Date.now(); o.u = String(location.href).slice(0, 300);
      buf.push(o); if (buf.length > 300) buf.splice(0, buf.length - 300);
      if (!tmr) tmr = setTimeout(fl, 400);
    } catch (e) {}
  }
  function fl() {
    tmr = null; if (!buf.length) return;
    const b = buf; buf = [];
    try { document.dispatchEvent(new CustomEvent(EV, { detail: JSON.stringify(b) })); } catch (e) {}
  }
  function el(t) {
    try {
      if (!t || !t.tagName) return '';
      let s = t.tagName.toLowerCase();
      if (t.id) s += '#' + t.id;
      if (t.className && typeof t.className === 'string') s += '.' + t.className.trim().split(/\s+/).slice(0, 2).join('.');
      let tx = '';
      if (!/^(input|textarea|select)$/i.test(t.tagName) && !t.isContentEditable) tx = (t.innerText || '').trim().slice(0, 40);
      return s.slice(0, 80) + (tx ? (' "' + tx.replace(/\s+/g, ' ') + '"') : '');
    } catch (e) { return '?'; }
  }

  // errors: script errors + failed resources (img/script/link/media)
  addEventListener('error', e => {
    const t = e.target;
    if (t && t !== window && t.tagName) out('resErr', { el: el(t), src: String(t.currentSrc || t.src || t.href || '').slice(0, 300) });
    else out('err', { msg: String(e.message).slice(0, 500), src: e.filename, line: e.lineno, col: e.colno, stack: e.error && String(e.error.stack).slice(0, 600) });
  }, true);
  addEventListener('unhandledrejection', e => out('rej', { reason: String(e.reason && (e.reason.stack || e.reason)).slice(0, 600) }));
  document.addEventListener('securitypolicyviolation', e => out('csp', { dir: e.violatedDirective, blocked: String(e.blockedURI || '').slice(0, 300), src: e.sourceFile, line: e.lineNumber }), true);

  // user actions
  for (const t of ['pointerdown', 'click', 'dblclick', 'contextmenu'])
    addEventListener(t, e => out('in.' + t, { el: el(e.target), x: e.clientX, y: e.clientY, b: e.button }), true);
  addEventListener('keydown', e => {
    const tg = e.target;
    if (tg && tg.type === 'password') return;
    const editable = tg && (tg.isContentEditable || /^(input|textarea|select)$/i.test(tg.tagName));
    const special = e.key.length > 1 || e.metaKey || e.ctrlKey || e.altKey;
    if (editable && !special) return;                     // never record typed text
    out('in.key', { key: e.key, mods: (e.metaKey ? 'M' : '') + (e.ctrlKey ? 'C' : '') + (e.altKey ? 'A' : '') + (e.shiftKey ? 'S' : ''), el: el(tg) });
  }, true);
  let lastWheel = 0;
  addEventListener('wheel', e => {
    const n = Date.now(); if (n - lastWheel < 1000) return; lastWheel = n;
    out('in.wheel', { dx: Math.round(e.deltaX), dy: Math.round(e.deltaY), el: el(e.target) });
  }, { capture: true, passive: true });

  // lifecycle
  document.addEventListener('visibilitychange', () => out('vis', { s: document.visibilityState }), true);
  addEventListener('pageshow', e => out('pageshow', { bf: e.persisted }));
  addEventListener('pagehide', e => { out('pagehide', { bf: e.persisted }); fl(); });
  addEventListener('focus', () => out('winfocus', {}));
  addEventListener('blur', () => out('winblur', {}));

  // media (video/audio) — buffering, stalls, errors (YouTube etc.)
  const ME = ['play', 'pause', 'waiting', 'stalled', 'error', 'ended', 'seeking', 'seeked', 'ratechange', 'emptied', 'abort', 'loadedmetadata', 'canplay'];
  for (const t of ME) document.addEventListener(t, e => {
    const v = e.target; if (!v || !/^(VIDEO|AUDIO)$/.test(v.tagName)) return;
    out('media.' + t, { el: el(v), t: +(v.currentTime || 0).toFixed(2), rs: v.readyState, ns: v.networkState, w: v.videoWidth, h: v.videoHeight, err: v.error && v.error.code, src: String(v.currentSrc || '').slice(0, 120) });
  }, true);

  // long tasks (main-thread jank)
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.duration > 200) out('longtask', { d: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}

  // WebSocket counters (cheap: counts + bytes per second, open/close codes; never payloads)
  const NWS = window.WebSocket;
  function track(ws, url) {
    const u = String(url).slice(0, 200); let n = 0, b = 0, sec = Math.floor(Date.now() / 1000);
    const tick = () => { const s = Math.floor(Date.now() / 1000); if (s !== sec) { if (n) out('ws.sec', { url: u, n, b }); n = 0; b = 0; sec = s; } };
    ws.addEventListener('open', () => out('ws.open', { url: u }));
    ws.addEventListener('close', e => { tick(); out('ws.close', { url: u, code: e.code, reason: String(e.reason || '').slice(0, 200), clean: e.wasClean }); });
    ws.addEventListener('error', () => out('ws.err', { url: u }));
    ws.addEventListener('message', e => { tick(); n++; const d = e.data; b += typeof d === 'string' ? d.length : (d && (d.byteLength || d.size)) || 0; });
  }
  if (NWS) {
    const W = function (url, prot) {
      const ws = prot !== undefined ? new NWS(url, prot) : new NWS(url);
      try { track(ws, url); } catch (e) {}
      return ws;
    };
    W.prototype = NWS.prototype;
    for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) W[k] = NWS[k];
    try { window.WebSocket = W; } catch (e) {}
  }
})();
