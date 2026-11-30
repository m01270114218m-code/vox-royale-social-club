#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/mobile"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"

cd "$ROOT"
npm install --no-audit --no-fund
npm test
npx tsc --noEmit
CAPACITOR=1 VITE_LOGIN_VIDEO=/media/ice_palace_login.mp4 npx vite build

WEB_DIR="$ROOT/.output/public"
test -d "$WEB_DIR/assets"
SHELL_HTML=""
for candidate in "$WEB_DIR/_shell.html" "$WEB_DIR/index.html"; do
  if [ -s "$candidate" ]; then SHELL_HTML="$candidate"; break; fi
done
test -n "$SHELL_HTML"

rm -rf "$MOBILE/www"
mkdir -p "$MOBILE/www"
cp -a "$WEB_DIR/." "$MOBILE/www/"
rm -f "$MOBILE/www/_headers"
if [ "$SHELL_HTML" != "$WEB_DIR/index.html" ]; then cp "$SHELL_HTML" "$MOBILE/www/index.html"; fi
test -s "$MOBILE/www/index.html"
grep -qE '<script[^>]+src=' "$MOBILE/www/index.html"

mkdir -p "$MOBILE/www/media"
SITE_URL="${SITE_URL:-}"
if [ -n "$SITE_URL" ]; then
  VIDEO_PATH=$(node -e "console.log(require('$ROOT/src/assets/media/ice_palace_login.mp4.asset.json').url)")
  curl -fsSL "$SITE_URL$VIDEO_PATH" -o "$MOBILE/www/media/ice_palace_login.mp4" || rm -f "$MOBILE/www/media/ice_palace_login.mp4"
fi

cd "$MOBILE"
npm install --no-audit --no-fund
npx cap sync android
cd "$MOBILE/android"
chmod +x gradlew
./gradlew --no-daemon assembleRelease
test -s "$APK"

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
APKSIGNER=$(find "$SDK_ROOT/build-tools" -type f -name apksigner 2>/dev/null | sort -V | tail -n 1)
test -n "$APKSIGNER"
"$APKSIGNER" verify --verbose "$APK"
"$APKSIGNER" verify --print-certs "$APK" | grep -E "Signer #|SHA-1|SHA-256"
echo "APK successfully built and signed: $APK"
