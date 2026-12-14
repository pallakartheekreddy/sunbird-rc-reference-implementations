# Deployment and demo guide

The three applications run on one Docker Compose stack and share common Sunbird
RC services while retaining separate Registry entities, issuers, identity realms
and verifier policies.

## Prerequisites

- Docker with Compose
- Node.js 22 or later
- A fixed public HTTPS hostname when a physical mobile wallet is used

## Start the stack

```bash
cd deploy
cp env.example .env
docker compose up -d
../scripts/bootstrap.sh
../scripts/seed-age-citizens.sh
../scripts/seed-agriculture.sh
../scripts/seed-education.sh
cd ..
npm install
```

For a mobile device, configure the public HTTPS origin before bootstrapping or
issuing credentials. See `scripts/enable-https.sh` and `deploy/env.example`.

## Open the applications

| Application | Verifier |
|---|---|
| Age verification | `/verifier/` |
| Agriculture and rural credit | `/bank/` |
| Master's eligibility | `/admissions/` |
| Employment eligibility | `/employer/` |

Issuance is initiated from the customized Paradym mobile wallet. Build it with
`scripts/build-wallet.sh`, supplying only the issuers required for the selected
application. The command-line wallet scripts can be used for repeatable local
evaluation, but the intended demonstration uses the mobile wallet.

## Signed sandbox APKs

The public sandbox serves two APKs at `/downloads/` (from `deploy/downloads/`,
which is gitignored). Users upgrade in place only if every build is signed with
the same key, so generate the keystore once and keep it:

```bash
keytool -genkeypair -alias sandbox -keyalg RSA -keysize 4096 -validity 10000 \
  -keystore ~/sunbird-sandbox-keys/sandbox.jks
```

Store the keystore outside the repository and its password in the team
password manager. Never commit either. Losing the key means users must
uninstall before they can install a new build.

```bash
export SANDBOX_KEYSTORE=~/sunbird-sandbox-keys/sandbox.jks
export SANDBOX_KEY_ALIAS=sandbox
export SANDBOX_KEYSTORE_PASSWORD='...'   # from the password manager
scripts/build-wallet.sh --issuer https://sandbox-rc.sunbird.org
scripts/build-verifier-mobile.sh --base https://sandbox-rc.sunbird.org
```

Set all three variables or none; with none the APKs keep Gradle's debug
signing. Copy the outputs to `deploy/downloads/wallet.apk` and
`deploy/downloads/verifier-mobile.apk`, and check the certificate with
`apksigner verify --print-certs`.

## Reset and repeat

The seed scripts are deterministic and safe to rerun against the demonstration
environment. Do not use the bundled synthetic identities, credentials, keys or
policies in production.
