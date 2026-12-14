# Age verification demo evidence

The working implementation and automated suites demonstrate wallet-driven
issuance, credential persistence, cross-device QR verification, same-device
deep-link verification, consent, selective disclosure, approved and denied
outcomes, refusal, tampering and replay protection.

See the [application guide](../../showcase/use-cases/age-verification.md) and
[testing guide](../../testing.md).

## Sandbox APKs

Built by `scripts/build-wallet.sh` and `scripts/build-verifier-mobile.sh`
against `https://sandbox-rc.sunbird.org`, served from `deploy/downloads/`.

| File | Package | Version | SHA-256 |
|---|---|---|---|
| `wallet.apk` | `id.paradym.wallet.preview` | 1.20.3 (1) | `0dd70818f2d8ba64a63f35a1fa9b155f40ec577e90c04ee2e4011cd481cdd458` |
| `verifier-mobile.apk` | `id.sunbird.ageverifier` | 1.0.0 (1) | `3c301747d68e303b4b4a1fafdade04828a233d9b2f8bba0d821fc512139ee5d8` |

Both are signed with the sandbox key (`CN=Sunbird RC Sandbox, O=Sunbird RC`).
Signing certificate SHA-256 fingerprint, from `apksigner verify --print-certs`:

`1384a84cad1f6736265e8449e019f591907bcd3fd082839be5102dece4a873a3`

## Phone run on sandbox-rc.sunbird.org — 14 Dec 2026

Device: Samsung Galaxy A05 (SM-A055F), Android 15. Followed only the reference page and
`https://sandbox-rc.sunbird.org/sandbox/`. Apps: wallet `id.paradym.wallet.preview` 1.20.3,
mobile verifier `id.sunbird.ageverifier` 1.0.0 (hashes above). Core images on the host
(v2.1.1-b0deb64f-age.1): core `1ea40904`, identity-service `36bea69b`, credential-schema
`4e26d232`, credentials-service `25caabe5`, oid4vc-service `453e7fbf`.

| Run | Citizen | Verifier | Result | Evidence |
|---|---|---|---|---|
| (a) adult at 18+ | Meera Nair (AGE-000001) | web `/verifier/?age=18` | APPROVED | `phone-run-2026-12-14/a1-*.png`, `a2-*.png` |
| (b) 16-year-old at 18+ | Priya Sharma (AGE-000008, `ageOver18: false`) | web | DENIED | `b-*.png` |
| (c) consent declined | Meera Nair | web | declined by the holder | `c-*.png` |
| (d) mobile verifier | Meera Nair | `verifier-mobile.apk`, same-device | APPROVED, all 9 checks incl. revocation | `d-*.png` |

`/api/verifier/usage` afterwards, country IN: `verifier|18|APPROVED: 2` (one extra, see below),
`verifier|18|DENIED: 1`, `verifier|18|declined: 1`, `mobile|18|APPROVED: 1`.
Screen recordings (`*.mp4`, ~58 MB) are kept out of git; ask Kartheek for them.

Found and fixed during the run:
- **Wallet rejected every credential** ("Error while retrieving credentials"): the credential's
  `status_list.uri` was `http://credential:3000/...`, unreachable from a phone. Fixed by setting
  `CREDENTIAL_SERVICE_PUBLIC_URL=https://sandbox-rc.sunbird.org` and a GET-only nginx route for
  `/credentials/status-list/` (POST → 403; nothing else of the credentials service exposed).

Notes for visitors (not bugs in this repo):
- With two age cards in the wallet, Paradym shares the first match without asking — the first
  Priya attempt shared Meera's card and was APPROVED. Hold one citizen's card at a time.
- Switching citizen needs a Keycloak sign-out
  (`/auth/realms/age/protocol/openid-connect/logout`), otherwise the wallet silently reuses the
  previous sign-in.
- With the store Paradym also installed, Android asks which app should open the sign-in return
  and `openid4vp://` links; pick "Sunbird Wallet (Preview)".
- The issuer list shows non-age credentials too (host setting `ADVERTISE_OWN_CREDENTIALS_ONLY=false`).
