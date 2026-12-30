#!/usr/bin/env python3
"""Local collector for the tab monitor (127.0.0.1 only, token-gated).

POST /ingest   JSON array of records  -> appended to hourly JSONL files (disk-capped)
GET  /config   live config.json (re-read every request; edit it any time)
GET  /hooks    live hooks.js    (re-read every request; injected into every attached tab)
GET  /cmd      long-poll: hands queued commands (files dropped in io/cmd/) to the extension
POST /result   command results -> io/res/<id>.json
GET  /health   status

Live files + logs live in the source dir when it is mounted (path in .src next to this file),
else fall back to this folder / a tmp dir. Nothing listens beyond loopback.
"""
import json, os, time, threading, shutil
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get('PC_PORT', '47321'))
TMP = '/private/tmp/.pcache'
IO = os.path.join(TMP, 'io')
for d in ('cmd', 'res', 'sent'):
    os.makedirs(os.path.join(IO, d), exist_ok=True)
LOCK = threading.Lock()
STATS = {'start': time.time(), 'recs': 0, 'batches': 0, 'last': 0}

def _read(p, default=b''):
    try:
        with open(p, 'rb') as f:
            return f.read()
    except Exception:
        return default

TOKEN = _read(os.path.join(HERE, 'token')).decode().strip()

def src_dir():
    s = _read(os.path.join(HERE, '.src')).decode().strip()
    return s if s and os.path.isdir(s) else ''

def logs_dir():
    s = src_dir()
    d = os.path.join(s, 'logs') if s else os.path.join(TMP, 'logs')
    os.makedirs(d, exist_ok=True)
    return d

def live(name):
    for base in (src_dir(), HERE):
        if base and os.path.isfile(os.path.join(base, name)):
            return _read(os.path.join(base, name))
    return b''

def cfg():
    try:
        return json.loads(live('config.json') or b'{}')
    except Exception:
        return {}

def cap_logs():
    """Keep the logs dir under config max_mb (default 400) by deleting the oldest hourly files."""
    while True:
        try:
            maxb = int(cfg().get('max_mb', 400)) * 1024 * 1024
            d = logs_dir()
            files = []
            for root, _, fs in os.walk(d):
                for f in fs:
                    p = os.path.join(root, f)
                    try:
                        files.append((os.path.getmtime(p), os.path.getsize(p), p))
                    except OSError:
                        pass
            files.sort()
            total = sum(s for _, s, _ in files)
            while files and total > maxb:
                _, s, p = files.pop(0)
                try:
                    os.remove(p); total -= s
                except OSError:
                    pass
            for root, dirs, fs in os.walk(d, topdown=False):
                if root != d and not os.listdir(root):
                    os.rmdir(root)
            # stale command results / sent markers older than 10 min
            for sub in ('res', 'sent'):
                for f in os.listdir(os.path.join(IO, sub)):
                    p = os.path.join(IO, sub, f)
                    if time.time() - os.path.getmtime(p) > 600:
                        os.remove(p)
        except Exception:
            pass
        time.sleep(60)

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _ok(self, body=b'ok', ctype='text/plain'):
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def _auth(self):
        if not TOKEN or self.headers.get('X-T') != TOKEN:
            self.send_response(403); self.end_headers(); return False
        return True

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/health':
            STATS['logs'] = logs_dir(); STATS['live_src'] = bool(src_dir())
            return self._ok(json.dumps(STATS).encode(), 'application/json')
        if not self._auth():
            return
        if u.path == '/config':
            return self._ok(live('config.json') or b'{}', 'application/json')
        if u.path == '/hooks':
            return self._ok(live('hooks.js'), 'text/javascript')
        if u.path == '/cmd':
            wait = min(float(parse_qs(u.query).get('wait', ['0'])[0] or 0), 28)
            end = time.time() + wait
            while True:
                cmds = []
                with LOCK:
                    for f in sorted(os.listdir(os.path.join(IO, 'cmd'))):
                        if not f.endswith('.json'):
                            continue
                        p = os.path.join(IO, 'cmd', f)
                        try:
                            cmds.append(json.loads(_read(p)))
                        except Exception:
                            pass
                        shutil.move(p, os.path.join(IO, 'sent', f))
                if cmds or time.time() >= end:
                    return self._ok(json.dumps(cmds).encode(), 'application/json')
                time.sleep(0.25)
        self.send_response(404); self.end_headers()

    def do_POST(self):
        u = urlparse(self.path)
        if not self._auth():
            return
        n = int(self.headers.get('Content-Length') or 0)
        body = self.rfile.read(n) if n else b''
        if u.path == '/ingest':
            try:
                recs = json.loads(body)
            except Exception:
                self.send_response(400); self.end_headers(); return
            c = cfg()
            dk = set(c.get('dropKinds') or []); di = set(c.get('dropIssueCodes') or [])
            dl = [x.lower() for x in (c.get('dropLogText') or [])]
            def keep(r):
                k = r.get('k')
                if k in dk: return False
                if k == 'issue' and r.get('code') in di: return False
                if dl and k in ('log', 'con') and any(x in str(r.get('text', '')).lower() for x in dl): return False
                return True
            STATS['dropped'] = STATS.get('dropped', 0) + len(recs)
            recs = [r for r in recs if isinstance(r, dict) and keep(r)]
            STATS['dropped'] -= len(recs)
            now = time.time()
            lt = time.localtime(now)
            day = os.path.join(logs_dir(), time.strftime('%Y-%m-%d', lt))
            os.makedirs(day, exist_ok=True)
            path = os.path.join(day, time.strftime('%H', lt) + '.jsonl')
            with LOCK:
                with open(path, 'a', encoding='utf-8') as f:
                    for r in recs:
                        f.write(json.dumps(r, separators=(',', ':'), ensure_ascii=False) + '\n')
            STATS['recs'] += len(recs); STATS['batches'] += 1; STATS['last'] = now
            return self._ok()
        if u.path == '/result':
            try:
                r = json.loads(body); rid = str(r.get('id') or int(time.time() * 1000))
            except Exception:
                self.send_response(400); self.end_headers(); return
            tmp = os.path.join(IO, 'res', rid + '.tmp')
            with open(tmp, 'wb') as f:
                f.write(body)
            os.replace(tmp, os.path.join(IO, 'res', rid + '.json'))
            return self._ok()
        self.send_response(404); self.end_headers()

if __name__ == '__main__':
    threading.Thread(target=cap_logs, daemon=True).start()
    ThreadingHTTPServer.daemon_threads = True
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
