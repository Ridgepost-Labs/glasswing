#!/usr/bin/env bash
# Headless smoke test for the packaged Linux build (run on Linux with Xvfb).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
APP="dist/Glasswing-linux-x64/Glasswing"
PORT="${CDP_PORT:-9339}"
PROFILE="$(mktemp -d)"
LOG="$(mktemp)"
APP_PID=""
cleanup() {
  if [ -n "${APP_PID}" ]; then
    kill "$APP_PID" 2>/dev/null || true
    sleep 1
    kill -9 "$APP_PID" 2>/dev/null || true
  fi
  rm -rf "$PROFILE" "$LOG"
}
trap cleanup EXIT

if [ ! -x "$APP" ]; then
  echo "missing executable: $APP"
  exit 1
fi

xvfb-run -a -s "-screen 0 1280x800x24" \
  env GLASSWING_USER_DATA="$PROFILE" GLASSWING_TEST=1 \
  "$APP" --no-sandbox --disable-gpu --remote-debugging-port="$PORT" >"$LOG" 2>&1 &
APP_PID=$!

READY=0
for _ in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:$PORT/json" >/dev/null 2>&1; then READY=1; break; fi
  sleep 0.5
done
if [ "$READY" != "1" ]; then
  echo "Glasswing did not expose its debug target. Log:"
  cat "$LOG" || true
  exit 1
fi

# Wait for the renderer's async init() to fill in platform/version labels.
for _ in $(seq 1 20); do
  FOOTER="$(CDP_PORT="$PORT" node test/cdp.js eval "document.getElementById('appVersion').textContent" 2>/dev/null || true)"
  case "$FOOTER" in
    *"Glasswing v"*) break ;;
  esac
  sleep 0.5
done

INFO="$(CDP_PORT="$PORT" node test/cdp.js eval "(async()=>{const info=await window.glasswing.appInfo();return JSON.stringify({title:document.title,version:info.version,platform:info.platform,encryption:info.encryptionLabel,secure:info.encryptionSecure,footer:document.getElementById('appVersion').textContent,storage:document.getElementById('storageValue').textContent});})()")"
echo "app info: $INFO"
EXPECTED_VERSION="$(node -p "require('./package.json').version")"
node -e "const i=JSON.parse(process.argv[1]); if(i.platform!=='linux') throw new Error('platform='+i.platform); if(i.version!==process.argv[2]) throw new Error('version='+i.version); if(!/Glasswing v/.test(i.footer||'')) throw new Error('footer='+i.footer); console.log('info checks passed');" "$INFO" "$EXPECTED_VERSION"

CAP="$(CDP_PORT="$PORT" node test/cdp.js eval "(async()=>{const r=await window.glasswing.captureScreen();return JSON.stringify({ok:r.ok,error:r.error||'',width:r.width||0,height:r.height||0,textChars:(r.text||'').length,hasImage:!!r.imageDataUrl});})()")"
echo "screen capture: $CAP"
node -e "const r=JSON.parse(process.argv[1]); if(!r.ok) throw new Error('capture failed: '+r.error); if(!r.hasImage) throw new Error('no image'); console.log('screen capture check passed');" "$CAP"

echo "smoke checks passed"
