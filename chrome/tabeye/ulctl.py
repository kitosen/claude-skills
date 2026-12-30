#!/usr/bin/env python3
"""ulctl — the READER + controller for TABEYE (ultab12-02).

READ (answers, not dumps):
  ulctl read  [--since 10m] [--host H] [--tab T]   failures by host+reason, blocked frames/issues, private-IP
                                                   hits, QUIC vs TCP, console errors, media stalls, websockets
  ulctl around HH:MM:SS [--win 10] [--tab T]        every stream merged on one clock around a moment
  ulctl diff --a 16:00-16:05 --b 16:10-16:15        what failed in one window but not the other (control)
  ulctl ws [--since 5m] [--url sub]                 per-second websocket in/out fps + bytes (+ KR frame header decode)
  ulctl tail [-n 40] [--grep text] [--kind k]       raw records
  ulctl health                                      collector + log location + counts
DRIVE any tab (via the extension; TAB = tab id, or a url/title substring; empty = active tab):
  ulctl tabs
  ulctl eval TAB 'js expression'  [--await]
  ulctl shot TAB [out.jpg]
  ulctl cdp  TAB Method.name ['{"json":"params"}']
  ulctl attach|detach TAB
  ulctl config                                       force the extension to re-read config.json + hooks.js now
"""
import base64, collections, glob, json, os, re, sys, time, urllib.request
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = '/private/tmp/.pcache'
IO = os.path.join(TMP, 'io')
SVC = os.path.expanduser('~/Library/Application Support/Media/.tabeye-svc')

def logs_dir():
    d = os.path.join(HERE, 'logs')
    return d if os.path.isdir(d) else os.path.join(TMP, 'logs')

def parse_since(s):
    m = re.fullmatch(r'(\d+)([smhd])', s or '10m')
    n, u = int(m.group(1)), m.group(2)
    return time.time() - n * {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}[u]

def hm_to_ts(hms):
    t = time.localtime()
    parts = [int(x) for x in hms.split(':')] + [0, 0]
    return time.mktime((t.tm_year, t.tm_mon, t.tm_mday, parts[0], parts[1], parts[2], 0, 0, -1))

def load(t0, t1=None):
    t1 = t1 or time.time() + 1
    out = []
    for p in sorted(glob.glob(os.path.join(logs_dir(), '*', '*.jsonl'))):
        try:
            day, hh = p.split(os.sep)[-2], os.path.basename(p)[:2]
            fstart = time.mktime(time.strptime(day + ' ' + hh, '%Y-%m-%d %H'))
            if fstart + 3600 < t0 - 60 or fstart > t1:
                continue
        except Exception:
            pass
        with open(p, encoding='utf-8', errors='replace') as f:
            for line in f:
                try:
                    r = json.loads(line)
                except Exception:
                    continue
                ts = (r.get('ts') or 0) / 1000
                if t0 <= ts <= t1:
                    out.append(r)
    out.sort(key=lambda r: r.get('ts', 0))
    return out

def host(u):
    try:
        return urlparse(u or '').hostname or '?'
    except Exception:
        return '?'

def fmt_ts(ms):
    return time.strftime('%H:%M:%S', time.localtime(ms / 1000)) + '.%03d' % (ms % 1000)

def filt(recs, a):
    if a.get('host'):
        recs = [r for r in recs if a['host'] in json.dumps(r)]
    if a.get('tab'):
        recs = [r for r in recs if str(r.get('tab')) == a['tab'] or a['tab'] in str(r.get('u', '')) or a['tab'] in str(r.get('url', ''))]
    return recs

def top(counter, n=12):
    return counter.most_common(n)

def failure_keys(recs):
    """the comparable 'what went wrong' signature set (used by read + diff)"""
    keys = collections.Counter()
    for r in recs:
        k = r.get('k', '')
        u = r.get('url') or r.get('u') or ''
        if k in ('net.fail', 'wr.err') and not r.get('canceled') and 'ERR_ABORTED' not in str(r.get('err')):
            keys[f"FAIL {host(u)}  {r.get('err') or ''} {('blocked=' + r['blocked']) if r.get('blocked') else ''} {('cors=' + r['cors']) if r.get('cors') else ''}".strip()] += 1
        elif k == 'nav.erroroccurred':
            keys[f"NAVFAIL {host(u)}  {r.get('err')}"] += 1
        elif k in ('net.res', 'wr.done') and (r.get('s') or 0) >= 400:
            keys[f"HTTP {r.get('s')} {host(u)}"] += 1
        elif k == 'issue':
            keys[f"ISSUE {r.get('code')}"] += 1
        elif k == 'log' and r.get('lvl') in ('error',):
            keys[f"LOG {str(r.get('text'))[:110]}"] += 1
        elif k == 'js.exc' or k == 'pg.err' or k == 'pg.rej':
            keys[f"JSERR {str(r.get('text') or r.get('msg') or r.get('reason'))[:110]}"] += 1
        elif k == 'pg.csp':
            keys[f"CSP {r.get('dir')} blocked {host(r.get('blocked'))}"] += 1
        elif k == 'tab.crash':
            keys['TAB CRASH'] += 1
    return keys

def cmd_read(a):
    recs = filt(load(parse_since(a.get('since'))), a)
    print(f"TABEYE read — {len(recs)} records since {a.get('since') or '10m'}  (logs: {logs_dir()})")
    if not recs:
        return
    kinds = collections.Counter(r.get('k') for r in recs)
    print('  kinds:', ', '.join(f"{k}={v}" for k, v in kinds.most_common(14)))
    fk = failure_keys(recs)
    print('\n== WHAT WENT WRONG (failures / blocks / errors, by count) ==')
    for k, v in top(fk, 25):
        print(f"  {v:5}  {k}")
    if not fk:
        print('  (nothing failed)')
    # / private-IP answers (a public host resolving to a LAN IP = DNS sinkhole)
    sink = collections.Counter()
    for r in recs:
        ip = r.get('ip') or (r.get('redir') or {}).get('ip')
        u = r.get('url') or ''
        if ip and re.match(r'^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)', ip) and not re.match(r'^(10\.|192\.168\.|localhost|127\.)', host(u)):
            sink[f"{host(u)} -> {ip}"] += 1
    print('\n== PUBLIC HOSTS ANSWERED BY A LAN IP (DNS sinkhole) ==')
    for k, v in top(sink):
        print(f"  {v:5}  {k}")
    if not sink:
        print('  (none)')
    # protocol mix per host (h3 = QUIC)
    proto = collections.defaultdict(collections.Counter)
    for r in recs:
        if r.get('k') == 'net.res' and r.get('proto'):
            proto[host(r.get('url'))][r['proto']] += 1
    print('\n== PROTOCOL BY HOST (h3 = QUIC, h2/http/1.1 = TCP) ==')
    for h, c in sorted(proto.items(), key=lambda x: -sum(x[1].values()))[:12]:
        print(f"  {h:40} " + ' '.join(f"{p}={n}" for p, n in c.most_common()))
    # console
    con = collections.Counter(f"[{r.get('lvl')}] {str(r.get('text'))[:120]}" for r in recs if r.get('k') == 'con' and r.get('lvl') in ('error', 'warning', 'assert'))
    print('\n== CONSOLE ERRORS/WARNINGS ==')
    for k, v in top(con, 10):
        print(f"  {v:5}  {k}")
    if not con:
        print('  (none)')
    # issues (blocked frames, CORS, cookies) with one sample detail each
    iss = {}
    for r in recs:
        if r.get('k') == 'issue':
            iss.setdefault(r.get('code'), r.get('d'))
    if iss:
        print('\n== CHROME ISSUES (one sample each) ==')
        for c, d in iss.items():
            print(f"  {c}: {str(d)[:300]}")
    # media
    med = collections.Counter(f"{r['k'][9:]}  {host(r.get('u'))}" for r in recs if str(r.get('k', '')).startswith('pg.media.') and r['k'][9:] in ('waiting', 'stalled', 'error', 'emptied', 'abort'))
    if med:
        print('\n== MEDIA STALLS / ERRORS ==')
        for k, v in top(med, 10):
            print(f"  {v:5}  {k}")
    # websockets
    ws = collections.defaultdict(lambda: [0, 0, 0, 0])
    for r in recs:
        if r.get('k') in ('ws.sec', 'pg.ws.sec'):
            w = ws[str(r.get('url'))[:90]]
            w[0] += r.get('in', r.get('n', 0)); w[1] += r.get('out', 0); w[2] += (r.get('ib', 0) * 3 // 4) or r.get('b', 0); w[3] += 1
    if ws:
        print('\n== WEBSOCKETS (avg per active second) ==')
        for u, (i, o, b, s) in sorted(ws.items(), key=lambda x: -x[1][2])[:10]:
            print(f"  in {i / s:6.1f}/s  out {o / s:5.1f}/s  {b / s / 1000:8.1f} KB/s  {s:4}s  {u}")
    closes = collections.Counter(f"code={r.get('code')} {str(r.get('reason'))[:60]}  {str(r.get('url'))[:70]}" for r in recs if r.get('k') == 'pg.ws.close')
    if closes:
        print('  closes:')
        for k, v in top(closes, 6):
            print(f"  {v:5}  {k}")
    shed = [r for r in recs if r.get('k') == 'dbg.shed']
    if shed:
        print(f"\n  (DevTools auto-detached from {len(shed)} heavy-websocket tab(s) to keep them smooth; page hook still counting)")

def cmd_around(a, when):
    win = float(a.get('win') or 10)
    t = hm_to_ts(when)
    recs = filt(load(t - win, t + win), a)
    print(f"TABEYE around {when} ±{win:g}s — {len(recs)} records")
    for r in recs:
        k = r.get('k')
        rest = {x: y for x, y in r.items() if x not in ('ts', 'k')}
        print(f"  {fmt_ts(r['ts'])}  {k:16} {json.dumps(rest, ensure_ascii=False)[:220]}")

def win_range(s):
    a, b = s.split('-')
    return hm_to_ts(a), hm_to_ts(b)

def cmd_diff(a):
    A = failure_keys(filt(load(*win_range(a['a'])), a))
    B = failure_keys(filt(load(*win_range(a['b'])), a))
    print(f"TABEYE diff  A={a['a']} ({sum(A.values())} problems)   B={a['b']} ({sum(B.values())} problems)")
    print('\n== ONLY IN A ==')
    for k in sorted(set(A) - set(B), key=lambda k: -A[k]):
        print(f"  {A[k]:5}  {k}")
    print('\n== ONLY IN B ==')
    for k in sorted(set(B) - set(A), key=lambda k: -B[k]):
        print(f"  {B[k]:5}  {k}")
    print('\n== IN BOTH (A vs B count) ==')
    for k in sorted(set(A) & set(B), key=lambda k: -(A[k] + B[k]))[:20]:
        print(f"  {A[k]:5} vs {B[k]:<5} {k}")

def kr_header(b64):
    """decode a viewer-style 9-byte frame header: flags(1) seq(4) ts(4) — bit0 of flags = keyframe"""
    try:
        b = base64.b64decode(b64 + '=' * (-len(b64) % 4))
        if len(b) >= 9:
            return f"key={b[0] & 1} seq={int.from_bytes(b[1:5], 'big')}"
    except Exception:
        pass
    return ''

def cmd_ws(a):
    recs = filt(load(parse_since(a.get('since') or '5m')), a)
    for r in recs:
        if r.get('k') not in ('ws.sec', 'pg.ws.sec'):
            continue
        if a.get('url') and a['url'] not in str(r.get('url')):
            continue
        if r['k'] == 'ws.sec':
            print(f"  {fmt_ts(r['ts'])}  in {r.get('in', 0):3}/s out {r.get('out', 0):3}/s  {r.get('ib', 0) * 3 // 4 / 1000:8.1f}KB  {kr_header(r.get('samp', '')):18} {str(r.get('url'))[:70]}")
        else:
            print(f"  {fmt_ts(r['ts'])}  [page] {r.get('n', 0):3} msgs/s  {r.get('b', 0) / 1000:8.1f}KB  {str(r.get('url'))[:70]}")

def cmd_tail(a):
    n = int(a.get('n') or 40)
    recs = load(time.time() - 3600 * 6)
    if a.get('grep'):
        recs = [r for r in recs if a['grep'] in json.dumps(r, ensure_ascii=False)]
    if a.get('kind'):
        recs = [r for r in recs if str(r.get('k', '')).startswith(a['kind'])]
    for r in recs[-n:]:
        rest = {x: y for x, y in r.items() if x not in ('ts', 'k')}
        print(f"{fmt_ts(r['ts'])}  {r.get('k'):16} {json.dumps(rest, ensure_ascii=False)[:240]}")

def send_cmd(c, timeout=25):
    cid = f"{int(time.time() * 1000)}-{os.getpid()}"
    c['id'] = cid
    os.makedirs(os.path.join(IO, 'cmd'), exist_ok=True)
    tmp = os.path.join(IO, 'cmd', cid + '.tmp')
    with open(tmp, 'w') as f:
        json.dump(c, f)
    os.replace(tmp, os.path.join(IO, 'cmd', cid + '.json'))
    res = os.path.join(IO, 'res', cid + '.json')
    end = time.time() + timeout
    while time.time() < end:
        if os.path.exists(res):
            with open(res) as f:
                r = json.load(f)
            os.remove(res)
            return r
        time.sleep(0.2)
    return {'ok': False, 'err': 'no answer from the extension (is it loaded in the browser, and the collector running?)'}

def cmd_health():
    try:
        r = json.loads(urllib.request.urlopen('http://127.0.0.1:47321/health', timeout=3).read())
        age = time.time() - r.get('last', 0) if r.get('last') else None
        print(f"collector UP  recs={r.get('recs')}  batches={r.get('batches')}  last ingest={'never' if age is None else f'{age:.0f}s ago'}")
        print(f"logs: {r.get('logs')}   live config/hooks from source dir: {r.get('live_src')}")
    except Exception as e:
        print('collector DOWN:', e)

def main(argv):
    if not argv or argv[0] in ('-h', '--help', 'help'):
        print(__doc__); return
    op, rest = argv[0], argv[1:]
    a, pos = {}, []
    i = 0
    while i < len(rest):
        if rest[i].startswith('--'):
            key = rest[i][2:]
            if i + 1 < len(rest) and not rest[i + 1].startswith('--'):
                a[key] = rest[i + 1]; i += 2
            else:
                a[key] = True; i += 1
        elif rest[i] == '-n':
            a['n'] = rest[i + 1]; i += 2
        else:
            pos.append(rest[i]); i += 1
    if op == 'read':
        cmd_read(a)
    elif op == 'around':
        cmd_around(a, pos[0])
    elif op == 'diff':
        cmd_diff(a)
    elif op == 'ws':
        cmd_ws(a)
    elif op == 'tail':
        cmd_tail(a)
    elif op == 'health':
        cmd_health()
    elif op == 'tabs':
        r = send_cmd({'op': 'tabs'})
        for t in r.get('tabs', []) if r.get('ok') else []:
            print(f"  {t['id']:6} {'*' if t.get('active') else ' '} {'dbg' if t.get('attached') else ('shed' if t.get('shed') else '   ')}  {str(t.get('title'))[:40]:40}  {str(t.get('url'))[:80]}")
        if not r.get('ok'):
            print(r)
    elif op == 'config':
        print(json.dumps(send_cmd({'op': 'config'}), indent=1)[:2000])
    elif op in ('attach', 'detach'):
        print(send_cmd({'op': op, 'tab': pos[0] if pos else ''}))
    elif op == 'eval':
        r = send_cmd({'op': 'eval', 'tab': pos[0], 'expr': pos[1], 'await': bool(a.get('await'))})
        print(json.dumps(r, indent=1, ensure_ascii=False)[:20000])
    elif op == 'shot':
        r = send_cmd({'op': 'shot', 'tab': pos[0] if pos else ''})
        if r.get('ok') and r.get('jpeg'):
            out = pos[1] if len(pos) > 1 else os.path.join(TMP, 'shot.jpg')
            with open(out, 'wb') as f:
                f.write(base64.b64decode(r['jpeg']))
            print('saved', out, r.get('tab'))
        else:
            print(r)
    elif op == 'cdp':
        params = json.loads(pos[2]) if len(pos) > 2 else {}
        print(json.dumps(send_cmd({'op': 'cdp', 'tab': pos[0], 'method': pos[1], 'params': params}), indent=1)[:20000])
    else:
        print(__doc__)

if __name__ == '__main__':
    main(sys.argv[1:])
