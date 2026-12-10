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
  echo "VITE_GOOGLE_WEB_CLIENT_ID is required for native Google sign-in. Add the Google OAuth Web client ID to GitHub Actions secrets before building a release." >&2
  exit 1
fi
# The Capacitor SPA build emits the complete shell/assets, but the current TanStack Start
# prerender runner can return exit code 1 after successfully writing the shell. Treat that
# runner status as recoverable only when the required build output is actually present.
if ! CAPACITOR=1 VITE_LOGIN_VIDEO=/media/ice_palace_login.mp4 npx vite build; then
  echo "Vite returned a non-zero status; validating the generated Capacitor shell before failing."
  test -s "$ROOT/dist/client/_shell.html" || test -s "$ROOT/dist/client/index.html"
  test -d "$ROOT/dist/client/assets"
fi

test -s "$ROOT/mobile/android/app/src/main/java/com/sadachat/app/NativeGoogleAuth.java"
grep -q 'registerPlugin<NativeGoogleAuthPlugin>("NativeGoogleAuth")' "$ROOT/src/components/app/session.ts"
grep -q 'signInWithIdToken' "$ROOT/src/components/app/session.ts"

WEB_DIR="$ROOT/.output/public"
if [ ! -d "$WEB_DIR/assets" ] && [ -d "$ROOT/dist/client/assets" ]; then
  WEB_DIR="$ROOT/dist/client"
fi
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

# Ensure the Android 16 platform and matching build tools required by Google Play
# are installed on clean CI runners before Gradle configures the Android project.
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

# Maven Central can temporarily return HTTP 429 on GitHub-hosted runners.
# Retry dependency resolution without changing the app or its dependencies.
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

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
APKSIGNER=$(find "$SDK_ROOT/build-tools" -type f -name apksigner 2>/dev/null | sort -V | tail -n 1)
test -n "$APKSIGNER"

# assembleRelease uses the permanent RELEASE_KEYSTORE_* Gradle signing config.
# Never replace that certificate with a temporary debug key.
"$APKSIGNER" verify --verbose "$APK"
"$APKSIGNER" verify --print-certs "$APK" | grep -E "Signer #|SHA-1|SHA-256"
jarsigner -verify "$AAB" >/dev/null
echo "APK successfully built and signed with the configured release key: $APK"
echo "AAB successfully built and signed with the configured release key: $AAB"
keytool -printcert -jarfile "$AAB" | grep -E "SHA1:|SHA256:"
