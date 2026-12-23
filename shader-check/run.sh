#!/bin/bash
set -u
cd "$(dirname "$0")/.."
export NODE_NO_WARNINGS=1
find_browser() {
  for c in chromium chromium-browser google-chrome google-chrome-stable chrome; do command -v "$c" && return 0; done
  for d in "${PLAYWRIGHT_BROWSERS_PATH:-}" "$HOME/.cache" /ms-playwright /root/.cache /home /opt /usr/lib /usr/local /var/lib; do
    [ -n "$d" ] && [ -d "$d" ] || continue
    f="$(find "$d" -type f \( -name chrome -o -name chromium -o -name chrome-headless-shell -o -name headless_shell \) -perm -u+x 2>/dev/null | sort | head -1)"
    [ -n "$f" ] && { echo "$f"; return 0; }
  done
}
node shader-check/build.ts "$PWD" "$PWD/shader-check/build" & BUILD=$!
CHROME="$(find_browser)"
if [ -z "$CHROME" ]; then echo "no browser yet, installing chromium on this machine"; npx -y playwright install --with-deps chromium > /tmp/browser-install.txt 2>&1; echo "install exit $?"; grep -iE "download|error|fail|chrom" /tmp/browser-install.txt | tail -8; CHROME="$(find_browser)"; fi
wait $BUILD || { echo "CHECK STOP: build failed"; exit 1; }
[ -n "$CHROME" ] || { echo "CHECK STOP: no browser on this machine"; echo "browsers path: ${PLAYWRIGHT_BROWSERS_PATH:-unset}"; ls -la "$HOME/.cache" /ms-playwright 2>&1 | head -20; tail -12 /tmp/browser-install.txt; exit 1; }
export CHROME; echo "browser: $CHROME $("$CHROME" --version 2>/dev/null)"
node shader-check/patch.ts "$PWD/public" "$PWD/shader-check/patched"
node shader-check/serve.mjs 5490 "$PWD/shader-check/build" "$PWD/public" & ONE=$!
node shader-check/serve.mjs 5491 "$PWD/shader-check/patched" "$PWD/shader-check/build" "$PWD/public" & TWO=$!
trap 'kill $ONE $TWO 2>/dev/null' EXIT
sleep 1
export WIDTH=960 HEIGHT=640 DPR=1 LIMIT="${LIMIT:-800}"
FAST=""; [ "${MERGESTORM_BOX:-}" = "1" ] && FAST="--use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist"
check() {
  export GPU_FLAGS="$FAST"
  node shader-check/check.ts "http://localhost:$1" shader-check/hall.json "shader-check/out/$2" "shader-check/$3"; CODE=$?
  if [ $CODE -eq 7 ]; then echo "no WebGL with the flags, again without them"; FAST=""; export GPU_FLAGS=""; node shader-check/check.ts "http://localhost:$1" shader-check/hall.json "shader-check/out/$2" "shader-check/$3"; CODE=$?; fi
  echo "PASS $2 exit $CODE"; return $CODE
}
date; check 5490 public plan.json; A=$?
date; check 5491 live-setting plan-live.json; B=$?
date; echo "CHECK exit public=$A live-setting=$B"; [ $A -eq 0 ] && [ $B -eq 0 ]
