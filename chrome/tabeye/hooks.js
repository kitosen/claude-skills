// LIVE HOOKS — edit this file any time. Within ~10s it is re-injected into every attached tab
// (and runs at the start of every new document). Keep it idempotent: it may run more than once per page.
// Report anything with __tpmh({...}) — it lands in the log as kind "hook".
(() => {
  window.__tpmh = (o) => { try { console.debug('__tpmh', JSON.stringify(o)); } catch (e) {} };
  // examples (uncomment / adapt):
  // __tpmh({ hello: location.host });
  // if (location.host.includes('youtube.com')) { setInterval(() => { const v = document.querySelector('video'); if (v) __tpmh({ yt: { t: v.currentTime, buffered: v.buffered.length && v.buffered.end(v.buffered.length - 1), q: v.getVideoPlaybackQuality && v.getVideoPlaybackQuality().droppedVideoFrames } }); }, 5000); }
})();
