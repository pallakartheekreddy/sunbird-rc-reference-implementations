#!/usr/bin/env bash
#
# Signs an APK in place when the sandbox signing variables are set; sourced-free,
# called as:  scripts/sign-apk.sh path/to/app.apk
#   SANDBOX_KEYSTORE  SANDBOX_KEYSTORE_PASSWORD  SANDBOX_KEY_ALIAS
# None set: leaves the APK as gradle produced it (debug-signed). Only some set: refuses.
set -euo pipefail
APK="$1"
set_count=0
for v in SANDBOX_KEYSTORE SANDBOX_KEYSTORE_PASSWORD SANDBOX_KEY_ALIAS; do
  [ -n "${!v:-}" ] && set_count=$((set_count + 1))
done
[ "$set_count" -eq 0 ] && { echo "  note: no SANDBOX_KEYSTORE* variables; APK keeps gradle's default signing" >&2; exit 0; }
[ "$set_count" -eq 3 ] || { printf '\n  Set all of SANDBOX_KEYSTORE, SANDBOX_KEYSTORE_PASSWORD and SANDBOX_KEY_ALIAS, or none.\n\n' >&2; exit 1; }
[ -f "$SANDBOX_KEYSTORE" ] || { echo "  no keystore at $SANDBOX_KEYSTORE" >&2; exit 1; }
SDK="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
APKSIGNER="$(ls "$SDK"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1)"
[ -n "$APKSIGNER" ] || { echo "  no apksigner under $SDK/build-tools" >&2; exit 1; }
export SANDBOX_KEYSTORE_PASSWORD
"$APKSIGNER" sign --ks "$SANDBOX_KEYSTORE" --ks-key-alias "$SANDBOX_KEY_ALIAS" \
  --ks-pass env:SANDBOX_KEYSTORE_PASSWORD "$APK"
"$APKSIGNER" verify --print-certs "$APK" | grep 'SHA-256'
