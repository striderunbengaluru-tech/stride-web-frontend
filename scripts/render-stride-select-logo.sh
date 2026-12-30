#!/bin/sh
# Renders scripts/stride-select-logo.html to the Stride Select logo PNGs and the
# link-preview (Open Graph) image.
# Needs Google Chrome installed; nothing is fetched from the network.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT="$ROOT/public/assets/images/stride-select"
mkdir -p "$OUT"

# render <mark> <width> <height> <device scale factor>
render() {
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars \
    --allow-file-access-from-files --force-device-scale-factor="$4" \
    --window-size="$2,$3" --virtual-time-budget=4000 \
    --screenshot="$OUT/stride-select-$1.png" \
    "file://$ROOT/scripts/stride-select-logo.html?mark=$1" >/dev/null 2>&1
  echo "wrote $OUT/stride-select-$1.png"
}

# The logos: 2160 x 2160.
for MARK in wordmark monogram dp; do
  render "$MARK" 1080 1080 2
done

# The link preview: exactly 1200 x 630, the size the platforms ask for.
render og 1200 630 1
