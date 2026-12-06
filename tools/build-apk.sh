#!/usr/bin/env bash
# Build the Android app from the same files the web version uses.
#
#   ./tools/build-apk.sh            -> debug APK, installs straight onto a phone
#   ./tools/build-apk.sh release    -> release APK (needs android/keystore.properties)
#
# Requires: JDK 17+, Gradle 8.9+, and ANDROID_HOME pointing at an Android SDK
# with platform 34 and build-tools 34.
set -euo pipefail
cd "$(dirname "$0")/.."

VARIANT="${1:-debug}"
ASSETS="android/app/src/main/assets"

: "${ANDROID_HOME:?ANDROID_HOME is not set - point it at your Android SDK}"

echo "==> copying the web app into the APK assets"
cp docs/index.html "$ASSETS/index.html"
cp docs/icon-192.png docs/icon-512.png "$ASSETS/"

echo "==> switching the page to the bundled fonts"
python3 - <<'PY'
import pathlib, re
p = pathlib.Path("android/app/src/main/assets/index.html")
h = p.read_text()
h = re.sub(r'[ \t]*<link rel="preconnect"[^>]*>\n?', '', h)
h = re.sub(r'[ \t]*<link href="https://fonts\.googleapis\.com[^>]*>',
           '<link href="fonts.css" rel="stylesheet">', h)
if 'fonts.css' not in h:
    raise SystemExit("could not find the Google Fonts link in docs/index.html")
if 'fonts.googleapis.com' in h:
    raise SystemExit("a Google Fonts reference is still in the page")
p.write_text(h)
print("   fonts.css linked, no remote font requests left")
PY

echo "==> gradle assemble${VARIANT^}"
cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties
gradle --no-daemon "assemble${VARIANT^}"

APK=$(find app/build/outputs/apk -name '*.apk' | head -1)
echo
echo "APK: $(cd .. && pwd)/android/$APK"
ls -lh "$APK"
