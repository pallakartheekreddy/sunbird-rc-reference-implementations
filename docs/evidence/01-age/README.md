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
