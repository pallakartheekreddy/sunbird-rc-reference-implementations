#!/usr/bin/env bash
#
# Builds the Age Check mobile verifier APK from services/verifier-mobile.
#
#   ./scripts/build-verifier-mobile.sh --base https://sandbox-rc.sunbird.org
#
# Signing: same SANDBOX_KEYSTORE / SANDBOX_KEYSTORE_PASSWORD / SANDBOX_KEY_ALIAS contract
# as build-wallet.sh (see scripts/sign-apk.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="$ROOT/services/verifier-mobile"
BASE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE="$2"; shift 2 ;;
    *) printf 'unknown argument: %s\n' "$1" >&2; exit 2 ;;
  esac
done
die() { printf '\n  %s\n\n' "$1" >&2; exit 1; }
[ -n "$BASE" ] || die "pass --base https://host (where the verifier service lives)"

n=0; for v in SANDBOX_KEYSTORE SANDBOX_KEYSTORE_PASSWORD SANDBOX_KEY_ALIAS; do [ -n "${!v:-}" ] && n=$((n+1)); done
[ "$n" = 0 ] || [ "$n" = 3 ] || die "set all of SANDBOX_KEYSTORE, SANDBOX_KEYSTORE_PASSWORD and SANDBOX_KEY_ALIAS, or none"

# Gradle's React Native plugin needs a JDK 17 exactly (see build-wallet.sh).
is_17() { [ -x "$1/bin/java" ] && "$1/bin/java" -version 2>&1 | head -1 | grep -q '"17'; }
if ! { [ -n "${JAVA_HOME:-}" ] && is_17 "$JAVA_HOME"; }; then
  JAVA_HOME=""
  for cand in /opt/homebrew/opt/openjdk@17 "$HOME/.sdkman/candidates/java"/17.*; do
    is_17 "$cand" && { JAVA_HOME="$cand"; break; }
  done
  [ -n "$JAVA_HOME" ] || die "no JDK 17 found; set JAVA_HOME"
fi
[ -n "${ANDROID_HOME:-}" ] || ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
[ -x "$ANDROID_HOME/platform-tools/adb" ] || die "set ANDROID_HOME to your Android SDK"
export JAVA_HOME ANDROID_HOME PATH="$JAVA_HOME/bin:$PATH"

# Both are baked in at prebuild time by app.config.js.
export VERIFIER_USE_CASE=age VERIFIER_AGE_THRESHOLD=18 VERIFIER_BASE_URL="$BASE"

cd "$APP"
[ -d node_modules ] || npm ci
npx expo prebuild --platform android --no-install --clean
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties
# One ABI, bounded memory: same reasons as build-wallet.sh.
# The generated file has no trailing newline, hence the leading blank line.
cat >> android/gradle.properties <<'GRADLEPROPS'

org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=2048m
org.gradle.workers.max=4
GRADLEPROPS
( cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a )

APK="$APP/android/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || die "gradle reported success but produced no APK at $APK"
# Prove the base URL is the one asked for.
unzip -p "$APK" assets/app.config | grep -q "$BASE" || die "APK does not embed $BASE"
"$ROOT/scripts/sign-apk.sh" "$APK"
printf '\n  %s\n  %s bytes\n\n' "$APK" "$(wc -c < "$APK" | tr -d ' ')"
