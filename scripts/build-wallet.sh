#!/usr/bin/env bash
#
# Builds the Android APK from the vendored wallet at vendor/paradym-wallet.
#
# Four things are load-bearing and none of them fails with a message that names
# the cause, so each is an assertion here rather than a paragraph in a runbook:
# a JDK 17 exactly, ANDROID_HOME, APP_VARIANT, and the issuer URL the wallet's
# directory screen is built from.
#
#   ./scripts/build-wallet.sh                 # issuer URL from deploy/.env
#   ./scripts/build-wallet.sh --issuer https://host
#
# Signing: with SANDBOX_KEYSTORE, SANDBOX_KEYSTORE_PASSWORD and SANDBOX_KEY_ALIAS all set
# the release APK is re-signed with that key (scripts/sign-apk.sh); none set leaves it as
# gradle produced it; a partial set is refused before the long build starts.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
WALLET="vendor/paradym-wallet"
APP="$WALLET/apps/wallet"

ISSUER="${CREDENTIAL_ISSUER_URLS:-}"
while [ $# -gt 0 ]; do
  case "$1" in
    --issuer) ISSUER="$2"; shift 2 ;;
    *) printf 'unknown argument: %s\n' "$1" >&2; exit 2 ;;
  esac
done

die() { printf '\n  %s\n\n' "$1" >&2; exit 1; }

# Fail in seconds, not after an hour of gradle, when the signing variables are half set.
n=0; for v in SANDBOX_KEYSTORE SANDBOX_KEYSTORE_PASSWORD SANDBOX_KEY_ALIAS; do [ -n "${!v:-}" ] && n=$((n+1)); done
[ "$n" = 0 ] || [ "$n" = 3 ] || die "set all of SANDBOX_KEYSTORE, SANDBOX_KEYSTORE_PASSWORD and SANDBOX_KEY_ALIAS, or none"

[ -d "$APP" ] || die "no vendored wallet at $APP — run ./scripts/vendor-wallet.sh"

# A JDK 17 EXACTLY. On 21 or 23 the React Native gradle plugin's jvmToolchain(17)
# makes Gradle try to provision one through the foojay-resolver 0.5.0 it pins,
# which touches an API removed in Gradle 9. The build then dies with
# "JvmVendorSpec ... IBM_SEMERU", which says nothing about JDK versions at all.
is_17() { [ -x "$1/bin/java" ] && "$1/bin/java" -version 2>&1 | head -1 | grep -q '"17'; }

# A shell whose JAVA_HOME points elsewhere is the normal case here — sdkman sets
# it to 11 — so look for a 17 rather than refusing outright, and say which one is
# being used. Only give up when the machine genuinely has none.
if [ -n "${JAVA_HOME:-}" ] && is_17 "$JAVA_HOME"; then
  :
else
  FOUND=""
  for cand in /opt/homebrew/opt/openjdk@17 "$(/usr/libexec/java_home -v 17 2>/dev/null || true)" \
              "$HOME/.sdkman/candidates/java"/17.*; do
    [ -n "$cand" ] && is_17 "$cand" && { FOUND="$cand"; break; }
  done
  [ -n "$FOUND" ] || die "no JDK 17 found. The React Native gradle plugin declares
  jvmToolchain(17); on an older JDK Gradle refuses outright, and on 21 or 23 it
  tries to provision a 17 through the foojay-resolver 0.5.0 it pins and dies with
  'JvmVendorSpec ... IBM_SEMERU', which names neither Java nor a version.
  Install one (brew install --cask temurin@17) or set JAVA_HOME."
  [ -n "${JAVA_HOME:-}" ] && printf '  note: JAVA_HOME was not a JDK 17; using %s\n' "$FOUND"
  JAVA_HOME="$FOUND"
fi
JV="$("$JAVA_HOME/bin/java" -version 2>&1 | head -1)"

# expo prebuild does not write android/local.properties, so without this the
# build stops at "SDK location not found".
if [ -z "${ANDROID_HOME:-}" ] && [ -d /opt/homebrew/share/android-commandlinetools ]; then
  ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
fi
[ -n "${ANDROID_HOME:-}" ] || die "set ANDROID_HOME to your Android SDK"
[ -x "$ANDROID_HOME/platform-tools/adb" ] || die "no platform-tools under $ANDROID_HOME"

# Empty hides the issuer directory entirely — the screen the demo opens on.
ISSUER_FROM="--issuer"
if [ -z "$ISSUER" ] && [ -f deploy/.env ]; then
  ISSUER="$(grep '^PUBLIC_URL=' deploy/.env | cut -d= -f2- || true)"
  ISSUER_FROM="deploy/.env PUBLIC_URL on THIS machine"
fi
[ -n "$ISSUER" ] || die "no issuer URL: pass --issuer, or run scripts/bootstrap.sh so deploy/.env has PUBLIC_URL"

# A LOOPBACK issuer cannot be reached from a phone, and nothing downstream says so: the
# build succeeds, the APK installs, and the issuer directory is simply empty because every
# metadata fetch failed. Building for a remote deployment on a machine that also runs a
# local stack takes that fallback silently, which is exactly how a wallet got shipped to a
# device pointing at http://localhost.
# The exception is a USB reverse tunnel: `adb reverse tcp:80 tcp:80` makes the phone's own
# localhost:80 reach this machine, so a loopback issuer url is then genuinely reachable --
# and it is the only way to demo a stack whose PUBLIC_URL is localhost without re-bootstrapping
# every DID under a new host. It has to be opt-in and loud rather than detected: the tunnel
# can be dropped by unplugging the cable, and the resulting failure (an empty issuer
# directory) names nothing.
case "$ISSUER" in
  *localhost*|*127.0.0.1*|*0.0.0.0*|*'[::1]'*)
    if [ "${ALLOW_LOOPBACK_ISSUER:-}" = true ]; then
      printf '  note: ALLOW_LOOPBACK_ISSUER=true — building against a loopback issuer:\n    %s\n' "$ISSUER" >&2
      printf '  This only works while `adb reverse tcp:80 tcp:80` is in place. Unplug the\n' >&2
      printf '  cable and the issuer directory goes empty with no error on the device.\n' >&2
    else
      die "the issuer url is a loopback address, taken from $ISSUER_FROM:
    $ISSUER
  A phone cannot reach it, so the issuer directory would be empty on the device with
  no error anywhere. Pass the deployment's url instead, one base per issuer:
    ./scripts/build-wallet.sh --issuer 'https://host/farmer,https://host/land'
  Or, for a USB-tethered device against a localhost stack, set up the tunnel and say so:
    adb reverse tcp:80 tcp:80
    ALLOW_LOOPBACK_ISSUER=true ./scripts/build-wallet.sh"
    fi ;;
esac

# Each entry is fetched at <url>/.well-known/openid-credential-issuer, so a deployment
# serving several issuers needs one base PER ISSUER, not just its host. PUBLIC_URL alone
# reaches only whichever issuer is mounted at the root.
case "$ISSUER" in
  *,*) : ;;
  *) printf '  note: one issuer base only (%s). A multi-issuer deployment needs a
        comma-separated list, e.g. https://host/farmer,https://host/land
' "$ISSUER" >&2 ;;
esac

export JAVA_HOME ANDROID_HOME
export PATH="$JAVA_HOME/bin:$PATH"
# Decides the package name. Without it the namespace becomes id.paradym.wallet
# while the generated autolinking sources still reference id.paradym.wallet.preview,
# and the build fails in javac with "package does not exist".
export APP_VARIANT=preview
export CREDENTIAL_ISSUER_URLS="$ISSUER"

# The showcase deployment this build trusts, assembled from deploy/.env rather than pinned
# in the wallet's source. Those DIDs carry the deployment's host and a uuid that changes on
# every re-bootstrap; committing them put a sandbox address in a public repository and went
# stale silently, which is how an 18+ badge reached a crop-credit consent screen.
#
# Override wholesale with SHOWCASE_DEPLOYMENT='{"baseUrl":...}' when building against a
# deployment whose .env is not on this machine.
if [ -z "${SHOWCASE_DEPLOYMENT:-}" ] && [ -f deploy/.env ]; then
  SHOWCASE_DEPLOYMENT="$(python3 - <<'PYEOF'
import json, re, pathlib
env = {}
for line in pathlib.Path("deploy/.env").read_text().splitlines():
    m = re.match(r"^([A-Z0-9_]+)=(.*)$", line)
    if m:
        env[m.group(1)] = m.group(2).strip().strip('"').strip("'")
base = env.get("PUBLIC_URL", "").rstrip("/")
dids = {k: env.get(v) for k, v in (
    ("age", "VERIFIER_DID"),
    ("bank", "BANK_VERIFIER_DID"),
    ("university", "UNIVERSITY_VERIFIER_DID"),
    ("employer", "EMPLOYER_VERIFIER_DID"),
) if env.get(v)}
print(json.dumps({"baseUrl": base, "verifierDids": dids}) if base else "")
PYEOF
)"
fi
export SHOWCASE_DEPLOYMENT="${SHOWCASE_DEPLOYMENT:-}"
if [ -n "$SHOWCASE_DEPLOYMENT" ]; then
  # Names and the base url only. The DIDs are long and say nothing useful on a terminal.
  printf '  showcase  %s (%s verifier DIDs)\n' \
    "$(printf '%s' "$SHOWCASE_DEPLOYMENT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["baseUrl"])')" \
    "$(printf '%s' "$SHOWCASE_DEPLOYMENT" | python3 -c 'import json,sys; print(len(json.load(sys.stdin).get("verifierDids",{})))')" >&2
else
  printf '  showcase  none configured — the wallet will name no showcase organisation\n' >&2
fi
# Falls back to the app scheme, which needs no App Link verification — the right
# choice against a demo host whose assetlinks.json cannot list a locally signed
# certificate.
export WALLET_REDIRECT_BASE_URLS=""

printf 'building the wallet\n  jdk     %s\n  sdk     %s\n  issuer  %s\n  variant %s\n\n' \
  "$JV" "$ANDROID_HOME" "$CREDENTIAL_ISSUER_URLS" "$APP_VARIANT"

[ -d "$APP/node_modules" ] || die "dependencies are not installed. Run:
  cd $WALLET && corepack pnpm install --frozen-lockfile"

( cd "$APP" && npx expo prebuild --platform android --no-install )
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$APP/android/local.properties"

# Memory, appended AFTER prebuild because prebuild regenerates gradle.properties and would
# discard an edit made before it -- the same reason local.properties is written here.
#
# The generated default is -Xmx2048m -XX:MaxMetaspaceSize=512m, and KSP does not fit in it:
# the build runs for over an hour and then dies with
#   > Task :expo-updates:kspReleaseKotlin FAILED
#   e: [ksp] java.lang.OutOfMemoryError: Metaspace
# Metaspace holds class metadata, and an annotation processor loads a great many classes, so
# raising -Xmx alone does nothing. The hour is not work: once Metaspace is exhausted the JVM
# spends it in continuous full GC, which on a 16 GB machine drives the whole box into swap --
# that run took Docker Desktop with it, killed by the OS for memory.
#
# workers.max caps the damage from the other half of the problem. Gradle builds several of
# the fourteen native CMake targets at once and each one's ninja takes every core, so the
# product oversubscribes an 8-core machine by an order of magnitude.
cat >> "$APP/android/gradle.properties" <<'GRADLEPROPS'

# Appended by scripts/build-wallet.sh -- see the comment there before changing these.
org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=2048m
kotlin.daemon.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=1024m
org.gradle.workers.max=4
GRADLEPROPS
# One ABI on purpose: the generated gradle.properties builds all four, which
# compiles every native module four times. That is how the first attempt spent
# two hours and fourteen minutes before dying in Skia's JNI compile.
# Force the JS bundle to be rebuilt. Gradle keys createBundleReleaseJsAndAssets on the JS
# SOURCES, but app.config.js reads CREDENTIAL_ISSUER_URLS and SHOWCASE_DEPLOYMENT from the
# ENVIRONMENT -- so pointing a build at a different deployment changes no tracked input, the
# task is considered up to date, and the previous bundle is packaged again. The build then
# prints the new issuer list and ships the old one.
#
# That is how a wallet built for a remote deployment was installed still carrying
# http://localhost, and the only visible symptom was an empty issuer directory on the device
# with no request ever reaching the server. Deleting the task's output is what makes it run.
rm -rf "$APP/android/app/build/generated/assets/react" \
       "$APP/android/app/build/intermediates/assets/release"
( cd "$APP/android" && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a )


APK="$APP/android/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || die "gradle reported success but produced no APK at $APK"
ANDROID_HOME="$ANDROID_HOME" "$ROOT/scripts/sign-apk.sh" "$APK"

# Prove the APK carries the issuer list it was asked for, rather than trusting that it does.
# The values live in the EXPO MANIFEST embedded at assets/app.config -- `extra` read through
# ExpoConstants.expoConfig -- and not in index.android.bundle, which is why grepping the JS
# bundle for them finds nothing even on a correct build.
EMBEDDED="$(unzip -p "$APK" assets/app.config 2>/dev/null \
  | python3 -c 'import json,sys; print("\n".join(json.load(sys.stdin).get("extra",{}).get("credentialIssuerUrls") or []))' 2>/dev/null)"
FIRST_ISSUER="${CREDENTIAL_ISSUER_URLS%%,*}"
case "$EMBEDDED" in
  *"$FIRST_ISSUER"*) printf '  embedded %s issuer url(s), first is %s\n' \
                       "$(printf '%s\n' "$EMBEDDED" | grep -c .)" "$FIRST_ISSUER" >&2 ;;
  *) die "the APK does not carry $FIRST_ISSUER in assets/app.config.
  It was built for a different deployment, and the only symptom on the device would be an
  empty issuer directory with no request reaching the server. Embedded instead:
$(printf '%s' "${EMBEDDED:-  (none)}")" ;;
esac
printf '\n  %s\n  %s bytes\n\n  install it with:\n    adb install -r %s\n\n' \
  "$APK" "$(wc -c < "$APK" | tr -d ' ')" "$APK"
