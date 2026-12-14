# Rebuilding the core images from shared source

The five core images this stack runs (`sunbird-rc-core`, `-identity-service`,
`-credential-schema`, `-credentials-service`, `-oid4vc-service`) are upstream
**sunbird-rc-core `v2.1.1` @ `b0deb64f`** plus the three Authority commits in this
directory. All three touch only `services/oid4vc-service/`.

Image: `ghcr.io/pallakartheekreddy/<name>:v2.1.1-b0deb64f-age.1`
(`CORE_IMAGE_REPO` / `CORE_IMAGE_TAG` in `deploy/env.example`).

Everything the old v2.1.0 Keycloak-as-authorization-server port added (its first
seven patches) is now in upstream v2.1.1, so it is no longer carried here.

## Base

| | |
|---|---|
| Repository | `https://github.com/Sunbird-RC/sunbird-rc-core.git` |
| Tag | `v2.1.1` |
| Commit | `b0deb64f` |

## The three patches

| # | Commit | What it does |
|---|---|---|
| 0001 | `65a190c7` | issues through a Sunbird RC Authority Service and carries `authorityCredentialId` into the SD-JWT |
| 0002 | `beb6a575` | acquires Authority tokens by client credentials and renews them before they expire |
| 0003 | `565bdae5` | records that the other age_verifier work is already in v2.1.1 |

Licence: MIT, same as upstream; see the root [`LICENSE`](../../LICENSE).

## Rebuilding

```bash
git clone https://github.com/Sunbird-RC/sunbird-rc-core.git
cd sunbird-rc-core
git checkout -b age-sandbox-core b0deb64f
git am /path/to/this-repo/patches/oid4vc-service/000*.patch

docker build --platform linux/amd64 \
  -t ghcr.io/pallakartheekreddy/sunbird-rc-oid4vc-service:v2.1.1-b0deb64f-age.1 \
  -f services/oid4vc-service/Dockerfile services/oid4vc-service
```

The other four images are upstream v2.1.1 built unchanged from their own
directories (`services/*`, and the registry from the repo root).

`--platform linux/amd64` is not optional for an amd64 host: an arm64 build is
refused at container-create time.

## Check

`git am` records a new committer and date, so compare the tree, not the commit id:

```bash
git rev-parse HEAD^{tree}   # 7f3c7a7695a7186b95c3b6335d4980b484756e20
```

## If a patch stops applying

Regenerate rather than hand-repair (no `--zero-commit`: the `From <sha>` line ties
a patch to its commit):

```bash
git format-patch --no-signature -o patches/oid4vc-service b0deb64f..age-sandbox-core
```

## Service tests

```bash
cd services/oid4vc-service && npm ci && npx jest
```

## Pushing

The images are local until pushed. Once pushed, append the registry digest to
`CORE_IMAGE_TAG` (`...-age.1@sha256:...`) before deploying.
