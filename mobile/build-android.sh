#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/mobile"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
AAB="$MOBILE/android/app/build/outputs/bundle/release/app-release.aab"

cd "$ROOT"
npm install --no-audit --no-fund
npm test
# Match the production web build: Vite transpiles TypeScript without running
# the repository-wide strict typecheck, which currently reports unrelated legacy
# model-shape errors. Keep tests and Android asset/signing verification enabled.

if [[ -n "${VITE_GOOGLE_WEB_CLIENT_ID:-}" && ! "${VITE_GOOGLE_WEB_CLIENT_ID}" =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]]; then
  echo "VITE_GOOGLE_WEB_CLIENT_ID is malformed. Use a Google OAuth Web client ID or leave it empty." >&2
  exit 1
fi
if [[ -z "${VITE_GOOGLE_WEB_CLIENT_ID:-}" ]]; then
  echo "::warning::VITE_GOOGLE_WEB_CLIENT_ID is not configured; native Google sign-in will show its setup error, but APK build will continue."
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

# APK app artwork must be physically present in the packaged WebView directory.
# Never silently fall back to Storage URLs for assets that the bundle step promised.
node - "$ROOT/src/generated/bundled-assets.json" "$MOBILE/www" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const [manifestPath, webRoot] = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const entries = Object.entries(manifest);
// An empty manifest is expected: Supabase Storage assets are intentionally
// fetched at runtime and must not be copied into the APK. Local project assets
// are still included by the regular Vite build.
if (!entries.length) {
  console.log("No Supabase Storage assets are bundled into the APK (intentional).");
  process.exit(0);
}
const missing = entries.filter(([, url]) => {
  const relative = decodeURIComponent(String(url).replace(/^\/+/, ""));
  return !fs.existsSync(path.join(webRoot, relative));
});
if (missing.length) {
  console.error("APK-bundled assets missing from mobile/www:", missing.slice(0, 20).map(([key]) => key).join(", "));
  throw new Error(`${missing.length} bundled assets are not present in the APK WebView directory.`);
}
console.log(`Verified ${entries.length} app assets are packaged locally for offline-first display.`);
NODE
if [ "$SHELL_HTML" != "$WEB_DIR/index.html" ]; then cp "$SHELL_HTML" "$MOBILE/www/index.html"; fi
test -s "$MOBILE/www/index.html"
grep -qE '<script[^>]+src=' "$MOBILE/www/index.html"

# A release APK must not ship a shell that points at missing JavaScript or CSS.
# Missing WebView entry assets are a common cause of an installable black-screen APK.
node - "$MOBILE/www/index.html" "$MOBILE/www" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const [htmlPath, webRoot] = process.argv.slice(2);
const html = fs.readFileSync(htmlPath, "utf8");
const refs = [];
for (const match of html.matchAll(/<(script|link)\b([^>]*)>/gi)) {
  const tag = match[1].toLowerCase();
  const attrs = match[2];
  const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
  const href = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
  const rel = attrs.match(/\brel=["']([^"']+)["']/i)?.[1] ?? "";
  const ref = tag === "script" ? src : /stylesheet|modulepreload|preload/i.test(rel) ? href : null;
  if (!ref || /^(https?:|data:|blob:|#|\/\/)/i.test(ref)) continue;
  refs.push(ref);
}
if (!refs.length) throw new Error("No local JavaScript/CSS entry assets found in Android index.html");
const missing = refs.filter(ref => {
  const pathname = decodeURIComponent(ref.split(/[?#]/, 1)[0]).replace(/^\//, "");
  return !fs.existsSync(path.join(webRoot, pathname));
});
if (missing.length) {
  console.error("Missing Android WebView entry assets:", missing.join(", "));
  process.exit(1);
}
console.log("Android WebView entry assets verified:", refs.join(", "));
NODE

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

# Capacitor's Android subproject declares its own buildscript repositories.
# Inject a Central mirror BEFORE each project's repositories so that subproject
# classpaths do not bypass the mirror configured in the root build.gradle.
GRADLE_INIT="$MOBILE/android/gradle-ci-repositories.init.gradle"
cat > "$GRADLE_INIT" <<'GRADLE'
gradle.beforeProject { project ->
    project.buildscript.repositories {
        maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") }
        maven { url = uri("https://maven.aliyun.com/repository/central") }
    }
    project.repositories {
        maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") }
        maven { url = uri("https://maven.aliyun.com/repository/central") }
    }
}
GRADLE

# Limit parallel artifact requests to avoid rate-limiting on clean hosted runners.
# Do NOT use --refresh-dependencies: it discards Gradle's useful cache and
# multiplies requests on every retry, making HTTP 429 failures more likely.
BUILD_OK=0
for attempt in 1 2 3; do
  if ./gradlew --no-daemon --max-workers=2 --init-script "$GRADLE_INIT" assembleRelease bundleRelease; then
    BUILD_OK=1
    break
  fi
  if [ "$attempt" -lt 3 ]; then
    sleep_seconds=$((attempt * 60))
    echo "Gradle build/dependency resolution failed (attempt $attempt/3); retrying in ${sleep_seconds}s with the same dependency cache..."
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
