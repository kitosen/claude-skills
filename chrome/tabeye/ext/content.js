// Isolated-world bridge: receives page-hook records (DOM CustomEvent) and forwards them to the worker.
(() => {
  let pend = [], t = null;
  document.addEventListener('__tpm_r', e => {
    try { const a = JSON.parse(e.detail); if (Array.isArray(a)) pend.push(...a); if (!t) t = setTimeout(send, 500); } catch (_) {}
  }, true);
  function send() {
    t = null; if (!pend.length) return;
    const b = pend; pend = [];
    try { chrome.runtime.sendMessage({ t: 'page', recs: b }); } catch (_) {}
  }
})();
