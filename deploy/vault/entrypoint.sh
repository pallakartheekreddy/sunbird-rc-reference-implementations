#!/bin/sh
# Vault with durable file storage, initialised once and unsealed on every start.
#
# `server -dev` kept every key in memory, so a Vault restart silently destroyed
# every issuer's signing key (sandbox-rc, 10 Dec). Here the data lives on the
# vault-data volume and the single unseal key + root token are written once to
# /vault/keys/init.json (a host directory, mode 600, never committed). On start:
# not initialised -> init and save (refused if a saved key already exists); then
# unseal with the saved key and make sure the services' token exists.
#
# The services' token (VAULT_TOKEN in .env) is created at init with that exact
# id, so an existing .env keeps working. Sandbox/dev only: the unseal key sits
# next to the data it protects.
set -eu
KEYS=/vault/keys/init.json
SERVICE_TOKEN="${VAULT_TOKEN:-local-root-token}"
export VAULT_ADDR=http://127.0.0.1:8200

cat > /tmp/vault.hcl <<'HCL'
storage "file" { path = "/vault/file" }
listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = 1
}
disable_mlock = true
HCL

vault server -config=/tmp/vault.hcl &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null; wait "$pid"' TERM INT

# `vault status`: 0 unsealed, 2 sealed, 1 not reachable yet.
rc=1
while [ "$rc" -eq 1 ]; do
  sleep 1
  rc=0; vault status >/dev/null 2>&1 || rc=$?
done

if vault status 2>/dev/null | grep -q '^Initialized *false'; then
  # Empty storage next to saved keys means the vault-data volume was lost or
  # swapped. Initialising would overwrite the only copy of the old unseal key and
  # root token, so stop and let an operator decide.
  if [ -f "$KEYS" ]; then
    echo "vault: storage is NOT initialised but $KEYS already exists." >&2
    echo "vault: refusing to init (it would overwrite the saved keys). Restore the vault-data" >&2
    echo "vault: volume that matches $KEYS, or move $KEYS aside to start a new, empty Vault." >&2
    kill "$pid"; exit 1
  fi
  vault operator init -key-shares=1 -key-threshold=1 -format=json > "$KEYS.tmp"
  chmod 600 "$KEYS.tmp"
  chown "$(stat -c %u:%g /vault/keys)" "$KEYS.tmp"
  mv "$KEYS.tmp" "$KEYS"
  echo "vault: initialised; keys saved to $KEYS"
fi

[ -f "$KEYS" ] || { echo "vault: initialised but $KEYS is missing; cannot unseal" >&2; kill "$pid"; exit 1; }
key=$(grep -A1 '"unseal_keys_b64"' "$KEYS" | tail -1 | tr -d ' ",')
vault operator unseal "$key" >/dev/null
echo "vault: unsealed"

# Every start, not just after init: a token that was revoked, or never created
# because a start died between init and here, is recreated with the same id.
root=$(grep '"root_token"' "$KEYS" | cut -d'"' -f4)
if VAULT_TOKEN="$root" vault token lookup "$SERVICE_TOKEN" >/dev/null 2>&1; then
  echo "vault: service token present"
else
  VAULT_TOKEN="$root" vault token create -id="$SERVICE_TOKEN" -policy=root -orphan >/dev/null
  echo "vault: service token created"
fi

wait "$pid"
