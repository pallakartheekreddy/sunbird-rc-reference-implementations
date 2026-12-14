# shellcheck shell=bash
# Registry write auth for the seed scripts.
#
# With REGISTRY_AUTH_ENABLED=true in deploy/.env (sandbox-rc), the registry refuses
# anonymous create/update with 401. Then this fetches a client_credentials token for
# the registry's admin client named in deploy/registry.env, from the realm the
# registry trusts (OAUTH2_RESOURCES_0_URI). The request runs inside the registry
# container so the token's `iss` is the internal Keycloak URL the registry checks.
# The client secret is piped straight from registry.env into that request: it never
# sits in a variable, an argument list or any output.
#
# Auth off (the local default): REG_AUTH_H stays empty and nothing else happens.
#
#   . "$ROOT/scripts/lib/registry-auth.sh"; registry_auth_headers
#   curl ... ${REG_AUTH_H[@]+"${REG_AUTH_H[@]}"} ...
registry_auth_headers() {
  REG_AUTH_H=()
  grep -qx 'REGISTRY_AUTH_ENABLED=true' "$ROOT/deploy/.env" 2>/dev/null || return 0
  local renv="$ROOT/deploy/registry.env" id uri tok
  id="$(sed -n 's/^sunbird_sso_admin_client_id=//p' "$renv" | tail -1)"
  uri="$(sed -n 's/^OAUTH2_RESOURCES_0_URI=//p' "$renv" | tail -1)"
  [ -n "$id" ] && [ -n "$uri" ] || { echo "registry auth is on but $renv names no admin client" >&2; return 1; }
  tok="$( { printf 'grant_type=client_credentials&client_id=%s&client_secret=' "$id"
            sed -n 's/^sunbird_sso_admin_client_secret=//p' "$renv" | tail -1 | tr -d '\r\n'; } \
    | docker compose -f "$ROOT/deploy/docker-compose.yml" exec -T registry \
        sh -c "wget -q -O- --header='Content-Type: application/x-www-form-urlencoded' --post-file=/dev/stdin '$uri/protocol/openid-connect/token'" 2>/dev/null \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])' 2>/dev/null)" \
    || { echo "could not get a registry token for client $id" >&2; return 1; }
  REG_AUTH_H=(-H "Authorization: Bearer $tok")
}
