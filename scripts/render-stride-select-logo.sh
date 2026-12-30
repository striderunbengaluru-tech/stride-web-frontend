#!/bin/sh
# Renders scripts/stride-select-logo.html to the Stride Select logo PNGs.
# Needs Google Chrome installed; nothing is fetched from the network.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT="$ROOT/public/assets/images/stride-select"
mkdir -p "$OUT"

for MARK in wordmark monogram dp; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars \
    --allow-file-access-from-files --force-device-scale-factor=2 \
    --window-size=1080,1080 --virtual-time-budget=4000 \
    --screenshot="$OUT/stride-select-$MARK.png" \
    "file://$ROOT/scripts/stride-select-logo.html?mark=$MARK" >/dev/null 2>&1
  echo "wrote $OUT/stride-select-$MARK.png"
done
