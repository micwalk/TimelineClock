#!/bin/bash
# Sets up a Claude Code cloud session for this repo, so agents start with the npm packages, the
# Android SDK and a warm Gradle cache instead of working them out each time (AGENTS.md, "Cloud
# sessions"). Paste it into the cloud environment's "Setup script" (keep that copy the same as this
# one) and add dl.google.com to its allowed hosts. Also runs by hand: bash scripts/cloud-setup.sh
#
# Runs as root in the folder that holds the checkout. A step that fails is reported and skipped:
# a session with half of this is better than one that doesn't start.
set -uo pipefail

SDK=/opt/android-sdk
GRADLE_HOME_DIR="${GRADLE_USER_HOME:-$HOME/.gradle}"
TOOLS_ZIP=commandlinetools-linux-11076708_latest.zip
say() { echo "[cloud-setup] $*"; }

REPO=
for d in . TimelineClock timelineclock; do
  if [ -f "$d/capacitor.config.ts" ]; then REPO=$(cd "$d" && pwd); break; fi
done
if [ -z "$REPO" ]; then say "TimelineClock isn't here: nothing to set up"; exit 0; fi

npm_packages() { cd "$REPO" && npm ci --no-audit --no-fund; }

android_sdk() {
  local tmp sm
  [ -d "$SDK/platforms/android-37" ] && return 0
  tmp=$(mktemp -d)
  curl -fsS --retry 3 -o "$tmp/tools.zip" "https://dl.google.com/android/repository/$TOOLS_ZIP" || return 1
  unzip -q "$tmp/tools.zip" -d "$tmp" || return 1
  sm="$tmp/cmdline-tools/bin/sdkmanager"
  mkdir -p "$SDK"
  yes 2>/dev/null | "$sm" --sdk_root="$SDK" --licenses >/dev/null 2>&1
  # Without platform-tools the build fails with "Failed to find target ... 'android-37'".
  "$sm" --sdk_root="$SDK" platform-tools "build-tools;35.0.0" "platforms;android-36" "platforms;android-37.0" \
    >/dev/null || return 1
  rm -rf "$tmp"
  # The SDK names it android-37.0; the Android Gradle plugin 8.13 asks for android-37. It needs both
  # there: without android-37.0 it downloads that again and fails the build.
  cp -r "$SDK/platforms/android-37.0" "$tmp" || return 1
  sed -i 's/platforms;android-37\.0/platforms;android-37/; s/<api-level>37\.0</<api-level>37</' "$tmp/package.xml"
  sed -i 's/ApiLevel=37\.0/ApiLevel=37/' "$tmp/source.properties"
  mv "$tmp" "$SDK/platforms/android-37" && chmod 755 "$SDK/platforms/android-37"
}

# Where the SDK is, and Google's mirror of Maven Central (which answers a cold build with false 404s).
gradle_settings() {
  mkdir -p "$GRADLE_HOME_DIR/init.d"
  touch "$GRADLE_HOME_DIR/gradle.properties"
  grep -q '^systemProp.android.home=' "$GRADLE_HOME_DIR/gradle.properties" ||
    echo "systemProp.android.home=$SDK" >> "$GRADLE_HOME_DIR/gradle.properties"
  cat > "$GRADLE_HOME_DIR/init.d/maven-central-mirror.gradle" <<'GRADLE'
def mirror = 'https://maven-central.storage-download.googleapis.com/maven2/'
allprojects {
    buildscript { repositories { maven { url = mirror } } }
    repositories { maven { url = mirror } }
}
GRADLE
}

# Downloads what the Android build needs by compiling it and running its unit tests.
gradle_warm() {
  (cd "$REPO" && npx cap sync android >/dev/null) || return 1
  cd "$REPO/android" && timeout 240 ./gradlew :app:testReleaseUnitTest --no-daemon --console=plain -q
}

step() {
  local start=$SECONDS
  if ("$1"); then say "$1: ok ($((SECONDS - start))s)"; else say "$1: FAILED ($((SECONDS - start))s), skipped"; return 1; fi
}

step npm_packages & npm=$!
step android_sdk & sdk=$!
wait $npm; npm_ok=$?
wait $sdk; sdk_ok=$?
step gradle_settings
if [ $npm_ok = 0 ] && [ $sdk_ok = 0 ]; then step gradle_warm; fi
exit 0
