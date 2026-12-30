#!/bin/bash
# Deploy TABEYE: bump the extension version, copy the extension + collector to a stable path (outside your repo),
# then (re)start the collector LaunchAgent and verify. Usage: deploy.sh [install|status|uninstall]
set -u
SRC="$(cd "$(dirname "$0")" && pwd)"
MEDIA="$HOME/Library/Application Support/Media"
EXT="$MEDIA/.tabeye-ext"            # the folder Chrome loads ("Load unpacked" this once)
SVC="$MEDIA/.tabeye-svc"        # collector + fallback config/hooks + token
LABEL="com.local.tabeye"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
PORT=47321

status() {
  launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E "state =|pid =" | head -2
  curl -s --max-time 3 "http://127.0.0.1:$PORT/health"; echo
  echo "ext version (loaded copy): $(/usr/bin/python3 -c "import json;print(json.load(open('$EXT/manifest.json'))['version'])" 2>/dev/null)"
}

case "${1:-install}" in
  status) status; exit 0 ;;
  uninstall)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null; rm -f "$PLIST"; echo "collector removed (extension folder left; remove it in chrome://extensions)"; exit 0 ;;
esac

# 1) bump the extension version (HARD RULE: every change = new version)
/usr/bin/python3 - "$SRC/ext/manifest.json" <<'PY'
import json,sys
p=sys.argv[1]; m=json.load(open(p)); v=[int(x) for x in m['version'].split('.')]; v[-1]+=1
m['version']='.'.join(map(str,v)); json.dump(m,open(p,'w'),indent=2); print('version ->',m['version'])
PY

# 2) validate before shipping
for f in background.js content.js pagehook.js; do node --check "$SRC/ext/$f" || { echo "JS syntax error in $f — not deploying"; exit 1; }; done
/usr/bin/python3 -m py_compile "$SRC/collector.py" "$SRC/ulctl.py" || { echo "python syntax error — not deploying"; exit 1; }

# 3) token (once) + copy to the stable path
mkdir -p "$EXT" "$SVC"; chmod 700 "$SVC"
[ -s "$SVC/token" ] || { /usr/bin/python3 -c "import secrets;print(secrets.token_hex(24))" > "$SVC/token"; chmod 600 "$SVC/token"; }
TOKEN="$(cat "$SVC/token")"
cp "$SRC/ext/manifest.json" "$SRC/ext/background.js" "$SRC/ext/content.js" "$SRC/ext/pagehook.js" "$EXT/"
printf 'self.TPM = { port: %s, token: "%s" };\n' "$PORT" "$TOKEN" > "$EXT/const.js"
cp "$SRC/collector.py" "$SRC/config.json" "$SRC/hooks.js" "$SVC/"
printf '%s\n' "$SRC" > "$SVC/.src"     # live config/hooks/logs come from the source dir while it is mounted

# 4) collector LaunchAgent (silent, always on, always restarts)
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>$SVC/collector.py</string></array>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>/dev/null</string><key>StandardErrorPath</key><string>/dev/null</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null; sleep 1
launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl kickstart -k "gui/$(id -u)/$LABEL"
sleep 1
echo "deployed: extension -> $EXT   collector -> $SVC"
status
