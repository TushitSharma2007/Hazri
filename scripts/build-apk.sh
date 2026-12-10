#!/usr/bin/env bash
# Builds Hazri.apk locally in Docker (no Java or Android SDK needed on this PC), signed with the
# key in ~/.hazri-signing (never in the repo). Output: apps/android/dist/Hazri.apk
# Usage (Git Bash): bash scripts/build-apk.sh [versionCode]
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd -W 2>/dev/null || pwd)"
keys="${HAZRI_SIGNING_DIR:-$HOME/.hazri-signing}"
keys="$(cd "$keys" && pwd -W 2>/dev/null || pwd)"
version="${1:-$(TZ=IST-5:30 date +%y%m%d%H)}"
mkdir -p "$repo/apps/android/dist"
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$repo/apps/android:/app" -v "$keys:/keys:ro" -v hazri-gradle-cache:/root/.gradle \
  -e ANDROID_KEYSTORE_FILE=/keys/hazri-android.p12 -e VERSION_CODE="$version" \
  -w /app ghcr.io/cirruslabs/android-sdk:34 bash -c '
    set -e
    export ANDROID_KEYSTORE_PASSWORD="$(cat /keys/password.txt)"
    if [ ! -x /root/.gradle/dist/gradle-8.10.2/bin/gradle ]; then
      mkdir -p /root/.gradle/dist && cd /root/.gradle/dist
      curl -sSLo g.zip https://services.gradle.org/distributions/gradle-8.10.2-bin.zip && unzip -q g.zip && rm g.zip
      cd /app
    fi
    /root/.gradle/dist/gradle-8.10.2/bin/gradle assembleRelease --no-daemon -q
    cp app/build/outputs/apk/release/app-release.apk dist/Hazri.apk'
cp "$repo/apps/android/dist/Hazri.apk" "$repo/apps/hazri/public/Hazri.apk"
echo "Built apps/android/dist/Hazri.apk (also copied to apps/hazri/public; run pnpm deploy:app to publish) (versionCode $version)"
