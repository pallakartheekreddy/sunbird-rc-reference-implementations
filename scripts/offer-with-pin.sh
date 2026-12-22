#!/bin/sh
# Issuer counter, pre-authorized code flow: creates an age-credential offer for a citizen
# that needs a 6-digit PIN (tx_code), prints the QR in the terminal and the PIN separately.
# The PIN is never inside the QR, so a photo of the QR alone cannot collect the card.
#
#   scripts/offer-with-pin.sh            offer for Meera Nair (AGE-000001 in seed-age-citizens.sh)
#
# The wallet scans the QR, asks for the PIN, and stores a new Age Verification Credential
# (dc+sd-jwt). Three wrong PINs end the offer; a used offer cannot be used again.
#
# Talks to the operator listener: OPS_URL, default http://127.0.0.1:8088 (on the host, or
# through `ssh -L 8088:127.0.0.1:8088`). CONFIG_ID overrides the credential configuration;
# by default it is the dc+sd-jwt "Age Verification Credential" schema.
#
# Runs node:20-alpine with the repo mounted, so `npm ci` must have been run at the repo
# root (it provides qrcode-svg). The QR is drawn for a dark terminal background.
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm --network host -v "$PWD":/app -w /app \
  -e OPS_URL="${OPS_URL:-http://127.0.0.1:8088}" -e CONFIG_ID="${CONFIG_ID:-}" \
  node:20-alpine node --input-type=module -e '
import QRCode from "qrcode-svg";
const ops = process.env.OPS_URL.replace(/\/$/, "");
let configId = process.env.CONFIG_ID;
if (!configId) {
  const configs = await (await fetch(`${ops}/credential-schema/oid4vci-configs`)).json();
  const age = configs.find((c) => c.name === "Age Verification Credential"
    // Schemas may still store the draft-13 name vc+sd-jwt; metadata advertises dc+sd-jwt.
    && (c.formats ?? []).some((f) => ["dc+sd-jwt", "vc+sd-jwt"].includes(f.format ?? f)));
  if (!age) { console.error(`no dc+sd-jwt Age Verification Credential schema at ${ops}`); process.exit(1); }
  configId = age.schemaId;
}
const res = await fetch(`${ops}/oid4vc/offer`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({
    credential_configuration_id: configId,
    tx_code_required: true,
    claims: { name: "Meera Nair", dateOfBirth: "1998-04-02", ageOver16: true, ageOver18: true },
  }),
});
const o = await res.json();
if (!res.ok) { console.error(res.status, o); process.exit(1); }
const m = new QRCode({ content: o.qr_data, ecl: "L", padding: 0 }).qrcode.modules;
const n = m.length, q = 2, light = (r, c) => r < 0 || c < 0 || r >= n || c >= n || !m[c][r];
let out = "";
for (let r = -q; r < n + q; r += 2) {
  for (let c = -q; c < n + q; c++) {
    const t = light(r, c), b = light(r + 1, c);
    out += t && b ? "█" : t ? "▀" : b ? "▄" : " ";
  }
  out += "\n";
}
console.log(out);
console.log("Offer: " + o.credential_offer_uri);
console.log("\n  PIN for the holder (say it, never put it in the QR):  " + o.tx_code + "\n");
'
