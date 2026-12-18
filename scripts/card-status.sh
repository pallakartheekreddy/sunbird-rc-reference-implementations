#!/usr/bin/env bash
# Suspend, reinstate or revoke an age card, for the demo's "when something changes" scene.
#
#   scripts/card-status.sh show                  newest card from the National Identity Authority
#   scripts/card-status.sh suspend               suspend that card   (reversible)
#   scripts/card-status.sh reinstate             reinstate it
#   scripts/card-status.sh revoke <credentialId> revoke a named card  (permanent, so never "newest")
#
# Any command also takes an explicit credential id. "Newest" is by issuance time: the issuer
# stores no name, only the holder key and the age answers, so the card you just collected in
# the wallet is the newest one. `show` prints its answers so you can check before you act.
#
# Talks to the operator listener: OPS_URL, default http://127.0.0.1:8088 (on the host, or
# through `ssh -L 8088:127.0.0.1:8088`).
set -euo pipefail
OPS="${OPS_URL:-http://127.0.0.1:8088}"
OPS="${OPS%/}"
die() { printf 'card-status: %s\n' "$*" >&2; exit 1; }

cmd="${1:-show}"
id="${2:-}"
case "$cmd" in show|suspend|reinstate) ;; revoke) [ -n "$id" ] || die "revoke needs an explicit credential id" ;; *) die "usage: $0 show|suspend|reinstate [credentialId] | revoke <credentialId>" ;; esac

if [ -z "$id" ]; then
  # The National Identity Authority is whoever authored the AgeProof schema.
  issuer="$(curl -fsS "$OPS/credential-schema/oid4vci-configs" \
    | python3 -c 'import json,sys; print(next(c["author"] for c in json.load(sys.stdin) if c.get("name")=="AgeProof"))')" \
    || die "could not find the AgeProof issuer at $OPS"
  id="$(curl -fsS -X POST "$OPS/credentials/search?limit=1" -H 'content-type: application/json' \
      -d "{\"issuer\":{\"id\":\"$issuer\"}}" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["id"])')" \
    || die "no card found for $issuer"
fi

show() {
  curl -fsS "$OPS/credentials/$id" | python3 -c '
import json, sys
s = json.load(sys.stdin).get("subject") or {}
yes = lambda v: "yes" if v in (True, "True", "true") else "no"
answers = [k.replace("age_over_", "over ") + ": " + yes(v)
           for k, v in sorted(s.items()) if k.startswith(("age_over", "ageOver"))]
print("  answers:", ", ".join(answers) or "(none)")'
  curl -fsS "$OPS/credentials/$id/status-history" | python3 -c '
import json, sys
h = json.load(sys.stdin)
h = h if isinstance(h, list) else h.get("history", [])
last = h[-1] if h else {}
print("  status: ", last.get("status") or last.get("toStatus") or "ISSUED", (last.get("reasonCode") or ""))' \
    || printf '  status:  (no history)\n'
}

printf 'card %s\n' "$id"
if [ "$cmd" != show ]; then
  # No `case` inside $(...): bash 3.2, still macOS's default, cannot parse it.
  if [ "$cmd" = suspend ]; then reason=UNDER_INVESTIGATION
  elif [ "$cmd" = reinstate ]; then reason=INVESTIGATION_CLEARED
  else reason="${REASON:-}"; fi
  if [ -z "$reason" ]; then
    reason="$(curl -fsS "$OPS/credentials/status-reasons?action=revoke" | python3 -c 'import json,sys; print(json.load(sys.stdin)["REVOKE"][0]["code"])')"
  fi
  out="$(curl -sS -w '\n%{http_code}' -X POST "$OPS/credentials/$id/$cmd" -H 'content-type: application/json' \
    -d "{\"reasonCode\":\"$reason\",\"note\":\"demo\"}")"
  code="${out##*$'\n'}"
  case "$code" in 2*) printf '  %s: done (%s)\n' "$cmd" "$reason" ;; *) die "$cmd -> HTTP $code: $(printf '%s' "${out%$'\n'*}" | head -c 200)" ;; esac
fi
show
