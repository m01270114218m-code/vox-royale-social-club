#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/mobile"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
AAB="$MOBILE/android/app/build/outputs/bundle/release/app-release.aab"

cd "$ROOT"
npm install --no-audit --no-fund
npm test
npx tsc --noEmit

if [[ ! "${VITE_GOOGLE_WEB_CLIENT_ID:-}" =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]]; then
  echo "::warning::VITE_GOOGLE_WEB_CLIENT_ID is missing or invalid. The app can build, but native Google sign-in requires a valid OAuth Web client ID."
fi

# Use the permanent upload key when configured; otherwise create a clearly
# identified debug-signed build so CI can still produce a test APK.
if [ -z "${RELEASE_KEYSTORE_FILE:-}" ]; then
  DEBUG_KEYSTORE="$HOME/.android/debug.keystore"
  mkdir -p "$(dirname "$DEBUG_KEYSTORE")"
  if [ ! -s "$DEBUG_KEYSTORE" ]; then
    keytool -genkeypair -v -keystore "$DEBUG_KEYSTORE" -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
  fi
  export RELEASE_KEYSTORE_FILE="$DEBUG_KEYSTORE"
  export RELEASE_KEYSTORE_PASSWORD=android
  export RELEASE_KEY_ALIAS=androiddebugkey
  export RELEASE_KEY_PASSWORD=android
  echo "::warning::No permanent release key configured; building a debug-signed test APK, not a Play Store release."
fi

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

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -n "$SDK_ROOT" ]; then
  SDKMANAGER=$(find "$SDK_ROOT/cmdline-tools" -type f -name sdkmanager 2>/dev/null | sort -V | tail -n 1)
  test -n "$SDKMANAGER" || { echo "Android sdkmanager is required to install API 36." >&2; exit 1; }
  set +o pipefail
  if yes | "$SDKMANAGER" --sdk_root="$SDK_ROOT" --install "platforms;android-36" "build-tools;36.0.0"; then
    SDK_INSTALL_STATUS=0
  else
    SDK_INSTALL_STATUS=$?
  fi
  set -o pipefail
  test "$SDK_INSTALL_STATUS" -eq 0
else
  echo "ANDROID_HOME or ANDROID_SDK_ROOT is required." >&2
  exit 1
fi

BUILD_OK=0
for attempt in 1 2 3; do
  if ./gradlew --no-daemon --refresh-dependencies assembleRelease bundleRelease; then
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
test -s "$AAB"

APKSIGNER=$(find "$SDK_ROOT/build-tools" -type f -name apksigner 2>/dev/null | sort -V | tail -n 1)
test -n "$APKSIGNER"
"$APKSIGNER" verify --verbose "$APK"
"$APKSIGNER" verify --print-certs "$APK" | grep -E "Signer #|SHA-1|SHA-256"
jarsigner -verify "$AAB" >/dev/null
echo "APK successfully built and signed: $APK"
echo "AAB successfully built and signed: $AAB"
keytool -printcert -jarfile "$AAB" | grep -E "SHA1:|SHA256:"
