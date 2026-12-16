#!/bin/sh
# Renders the store images from src/shots.html with headless Chrome.
cd "$(dirname "$0")"
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
SRC="file:///$(pwd -W 2>/dev/null || pwd)/src/shots.html"
PROFILE="$(mktemp -d)"
mkdir -p images
shot() { # name query width height [extra]
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" --force-device-scale-factor=1 \
    --window-size="$3,$4" $5 --screenshot="$(pwd -W 2>/dev/null || pwd)/images/$1.png" "$SRC?$2" >/dev/null 2>&1
  echo "images/$1.png"
}
for lang in en it; do
  for s in 1 2 3 4 5; do shot "screenshot-$s-$lang" "s=$s&lang=$lang" 1280 800; done
  shot "promo-small-$lang" "s=small&lang=$lang" 440 280
  shot "promo-marquee-$lang" "s=marquee&lang=$lang" 1400 560
done
shot "store-icon-128" "s=icon" 128 128 --default-background-color=00000000
rm -rf "$PROFILE"
