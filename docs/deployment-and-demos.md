# Deployment and demo guide

The three applications run on one Docker Compose stack and share common Sunbird
RC services while retaining separate Registry entities, issuers, identity realms
and verifier policies.

## Prerequisites

- Docker with Compose
- Node.js 22 or later
- A fixed public HTTPS hostname when a physical mobile wallet is used

## Core images (build them first)

The registry, identity, credential-schema and credentials services, and the
oid4vc instances that need no Authority patch (`oid4vc-service`, `-bank`,
`-university`, `-university-vp`, `-employer-vp`), run the upstream release:
`${RC_IMAGE_REPO}/<name>:${RC_IMAGE_TAG}`, by default
`ghcr.io/sunbird-rc/<name>:v2.2.0`. These pull as they are.

The four Authority issuers (`oid4vc-farmer`, `-land`, `-school`, `-college`)
need the Authority claim-source patches, which are not upstream. They run
`${CORE_IMAGE_REPO}/sunbird-rc-oid4vc-service:${CORE_IMAGE_TAG}`, by default
`ghcr.io/pallakartheekreddy/sunbird-rc-oid4vc-service:v2.1.1-b0deb64f-age.1`. It
is not on ghcr yet: the 23 Dec 2026 release publishes it. Until then a fresh
clone cannot pull it, so build it locally under exactly this tag:

- Source: branch `age-sandbox-core` of
  https://github.com/pallakartheekreddy/sunbird-rc-core-agri (upstream
  sunbird-rc-core `v2.1.1` @ `b0deb64f` plus the patches in
  `patches/oid4vc-service/`). Applying those patches to upstream gives the same
  tree.
- Commands and the tree check: `patches/oid4vc-service/README.md`. The oid4vc
  image is:

```bash
git clone -b age-sandbox-core https://github.com/pallakartheekreddy/sunbird-rc-core-agri.git
cd sunbird-rc-core-agri
docker build --platform linux/amd64 \
  -t ghcr.io/pallakartheekreddy/sunbird-rc-oid4vc-service:v2.1.1-b0deb64f-age.1 \
  -f services/oid4vc-service/Dockerfile services/oid4vc-service
```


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

A public sandbox (`SANDBOX_PUBLIC_CITIZENS=true`) must also set
`SANDBOX_CITIZEN_PASSWORD` in `deploy/.env` before bootstrapping. That page
publishes it, and it belongs only to the citizens in `deploy/sandbox-citizens.json`.
Unset, it falls back to `DEMO_CITIZEN_PASSWORD`, which also unlocks every
`farmer.*` and `learner.*` account.

Vault keeps its signing keys on the `vault-data` volume, and its unseal key and
root token in `deploy/vault-keys/init.json`. Back up `deploy/vault-keys/` and the
`vault-data` volume together: neither works without the other, and Vault refuses
to start with keys but empty storage.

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
