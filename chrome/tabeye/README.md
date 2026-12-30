# TABEYE (ultra-log of every browser tab)

Extension = a permanent dumb pipe (DevTools on every tab + iframes, webRequest/webNavigation, page hook) -> local
collector (127.0.0.1:47321). Brains on disk, editable any time: `config.json`, `hooks.js`, command queue, `ulctl.py`.

Organs: ext/background.js (pipe) · ext/pagehook.js (in-page: actions, media, CSP, WS counters) · ext/content.js (bridge)
· collector.py (ingest, live config/hooks, cmd long-poll, disk cap) · ulctl.py (reader + controller) · deploy.sh.

Quick use:  python3 ulctl.py read --since 15m      # what went wrong
            python3 ulctl.py around 16:42:10        # everything at that moment
            python3 ulctl.py eval youtube 'document.querySelector("video").currentTime'
            python3 ulctl.py shot example.com out.jpg
Control test (2026-12-02, before the extension was loaded): auth 403 without token; reader named a synthetic
DNS sinkhole (www.youtube.com -> 192.168.4.1), an XFO-blocked login.corp frame + its issue, and an h3 host;
command round-trip OK.
