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

# Maven Central can temporarily return HTTP 429 on GitHub-hosted runners.
# Retry dependency resolution without changing the app or its dependencies.
BUILD_OK=0
for attempt in 1 2 3; do
  if ./gradlew --no-daemon --refresh-dependencies assembleRelease; then
    BUILD_OK=1
    break
  fi
  if [ "$attempt" -lt 3 ]; then
    sleep_seconds=$((attempt * 45))
    echo "Gradle dependency resolution failed (attempt $attempt/3); retrying in ${sleep_seconds}s..."
    sleep "$sleep_seconds"
  fi
done
test "$BUILD_OK" -eq 1
test -s "$APK"

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
APKSIGNER=$(find "$SDK_ROOT/build-tools" -type f -name apksigner 2>/dev/null | sort -V | tail -n 1)
ZIPALIGN=$(find "$SDK_ROOT/build-tools" -type f -name zipalign 2>/dev/null | sort -V | tail -n 1)
test -n "$APKSIGNER"
test -n "$ZIPALIGN"

# Release is assembled unsigned, then signed in CI with the prepared runner key.
SIGNED_APK="${APK%.apk}-signed.apk"
"$ZIPALIGN" -f -p 4 "$APK" "$SIGNED_APK"
mv "$SIGNED_APK" "$APK"
"$APKSIGNER" sign --ks "$HOME/.android/debug.keystore" --ks-pass pass:android --ks-key-alias androiddebugkey --key-pass pass:android --out "$APK.signed" "$APK"
mv "$APK.signed" "$APK"

"$APKSIGNER" verify --verbose "$APK"
"$APKSIGNER" verify --print-certs "$APK" | grep -E "Signer #|SHA-1|SHA-256"
echo "APK successfully built and signed: $APK"
