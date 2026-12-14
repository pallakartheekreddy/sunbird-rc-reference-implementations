# Age sandbox matching the reference page — design

**Date:** 14 Dec 2026 · **Branch:** `feat/age-sandbox` (off `feat/age-inji-pex`) · **Status:** draft for approval (builder check done)

## Why

The Age Assurance Reference page (`Age Assurance Reference.html`, section "04 · Watch & try →
How to use the sandbox") tells government teams to run the sandbox steps (three parties, 1.1–3.3) on a live sandbox, unattended,
in 30–45 minutes. The sandbox must do exactly what the page says, or the first thing a country
team sees is a broken promise.

Success: a policy lead with a laptop and an Android phone, following only the page, completes
all steps (1.1–3.3) as one citizen; then picks the 16-year-old and sees the verifier decline; then
declines consent and sees the verifier receive nothing.

## The page's sandbox steps (the spec — page revision of 14 Dec, Anand)

Three parties, numbered like the page's ecosystem section. "Before you start, open the citizen
wallet from the sandbox link on your phone."

| # | Party | Step | Ready for you | You do | Look for |
|---|---|---|---|---|---|
| 1.1 | Issuer | Pick a citizen from the registry | Registry seeded with synthetic citizens of different ages, verified DoB | Pick a citizen from the sandbox list | The authoritative DoB |
| 1.2 | Issuer | Issue the age credential | Issuer, did:web, age schema, OpenID4VCI, signing with the issuer's keys | In the wallet, sign in as the citizen and request the age credential | Issuer signature, thresholds included |
| 2.1 | Citizen & wallet | Accept the credential | Paradym customised for Sunbird RC, standing in for a government-provided wallet | Accept the credential | What the citizen holds |
| 3.1 | Verifier | Verifier requests proof | Web verifier and mobile verifier app, OpenID4VP | Open the web verifier, press "Start age check", or use the mobile verifier | Threshold requested, presentation QR |
| 3.2 | Verifier | Citizen consents or declines | Wallet consent screen: who asks, what is shared, what stays private | Scan, consent or decline | Only the requested threshold is offered; name and DoB stay in the wallet |
| 3.3 | Verifier | Verifier validates and decides | Decision screen at the verifier | Watch the result | "Over 18" or "declined"; name and DoB never reach it |

"To try another case, return to 1.1 and pick a different citizen — for example, one aged 16."

Also promised: synthetic data only, kept 30 days; usage counted by country and flow, no
personal data logged; three URLs (web verifier, wallet APK, mobile verifier APK) and an
"Open the sandbox" button.

## Goals, non-goals, anti-goals

| Goals | Non-goals | Anti-goals (failure even if it works) |
|---|---|---|
| Core services run upstream `v2.1.1` (pinned commit) | | |
| Every sandbox step on the page is true on `sandbox-rc.sunbird.org` | iOS wallet or verifier build | Breaking the demos already on `sandbox-rc.sunbird.org` (education `university-vp` / `employer-vp`, agriculture) |
| Self-serve: page + sandbox, no presenter | A browser wallet | Logging IPs, names, DoBs, citizen IDs or transaction IDs for usage counts |
| EN / FR / PT / ES for new strings | New core features beyond porting what upstream lacks | Exposing real credentials: only synthetic citizens and a per-deployment demo password are public |
| Usage counted by country and flow, pruned at 30 days | Replacing `/try/` (it stays as an extra route) | Any third-party analytics or tracking script |

## Decisions (Kartheek, 14 Dec)

- **Fix the build to match the page**, except where noted below.
- **Host:** `sandbox-rc.sunbird.org` (closes plan question B4).
- **iOS / browser:** change the page text, not the build. The page will say "an Android phone"
  and "the demo wallet installs from a link". iOS is a later item needing an Apple developer build.
- **Usage:** build country-and-flow counting, kept 30 days.

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **1. Extend the existing age services and nginx** (age-issuer, verifier, verifier-web, seed/bootstrap) | Smallest change; the sandbox runs the real components | **Chosen** |
| 2. Rewrite the page around `/try/` (create-your-own citizen, store Paradym, offer QR) | No new code, but changes the page's story (registry "pick a citizen", wallet sign-in) | Rejected: user chose to fix the build |
| 3. Separate sandbox portal service | Clean split, but duplicates citizen logic for a static list | Rejected |

Usage counting, country source:

| Option | Trade-off | Outcome |
|---|---|---|
| **a. Verifier looks up country from `X-Real-IP` in an in-memory IP→country table (DB-IP "IP to Country Lite" CSV, CC BY 4.0), downloaded at image build** | No new npm dependency, no nginx module; IP used for the lookup and discarded. sandbox-rc has no CDN in front (checked 14 Dec: `server: nginx`, no `cf-` headers), so no CDN country header is trusted | **Chosen** |
| b. nginx `geoip2` module | `nginx:alpine` (nginx.org build) has no matching module package; would need a custom image | Rejected |
| c. `maxmind` npm package + mmdb | New dependency for a binary search a few lines can do | Rejected |

## What gets built

### 0. Core services on upstream `v2.1.1` (Kartheek, 14 Dec: "use latest v2.1.1 for all registry and credential services")

**Today (checked 14 Dec):** the stack pins `RELEASE_VERSION=v2.1.0` (registry, identity, credential-schema,
credentials) and `OID4VC_IMAGE=sunbird-rc-oid4vc-service:v2.1.0-authcode.9caf3c2b`, a local build of
v2.1.0 + `patches/oid4vc-service/0001–0009`. Our core branch `age_verifier` is **186 commits behind**
upstream `v2.1.1`.

**Upstream `v2.1.1`** is a branch, not a tag, and has no published images (ghcr has only `v2.1.0` and
`v2.1.0.1`). Head on 14 Dec: `b0deb64f` (merge of #401). It already contains our #371 (Keycloak as
authorization server) and #399 (age-verification fixes), plus status-list/revocation lifecycle,
SD-JWT `exp` from `validUntil`, ES256-only JOSE advertising (#407), PEX, web verifier (#400) and OIDF
conformance tests.

| Service | Source | Image |
|---|---|---|
| registry (Java) | `java/` is **unchanged** between v2.1.0 and v2.1.1 | built from `b0deb64f` anyway so every core image carries one tag |
| identity-service, credential-schema, credentials-service, oid4vc-service | `b0deb64f` (+ ports below) | built locally, tag `v2.1.1-b0deb64f[-age.N]`, pushed to the fork's ghcr; pinned in `deploy/env.example` by digest |

**Ports:** new core branch `age-sandbox-core` off `origin/v2.1.1@b0deb64f`. `git cherry` against
`age_verifier` shows these not yet upstream, each to be checked by feature, not just patch id, and
ported only if still missing:
- Authority Service issuance + token renewal (0008, 0009): **not upstream**; needed by the
  education/agriculture demos on the same host, not by age.
- Keycloak authorization-code port / narrowing (0001, 0003), issuer-type refusal and over-disclosure
  check (0006, 0007), `ldp_vc` `@context` and `credential_definition` resolution, birthday expiry:
  upstream has equivalents (`authorization_code`, `ADVERTISE_OWN_CREDENTIALS_ONLY`,
  `unrequested` disclosure, birthday-expiry comment in `oid4vci.service.ts`); confirm behaviour, drop
  our copy if equivalent.
- `patches/oid4vc-service/` in this repo is regenerated against `b0deb64f` (or emptied if nothing remains).

**Risks to test first:**
- #407 advertises only ES256 for JOSE/COSE: the age issuer's SD-JWT signing key type must still work
  with Paradym.
- Credentials status-list changes (JSON-LD must be VC 2.0 when the status list is on): this affects the
  `ldp_vc`/Inji path and the education/agriculture credentials.
- Prisma migrations on existing sandbox-rc databases: v2.1.1 has a `prisma-migrations-portable-ddl`
  fix branch. Migrate a copy of the snapshot before touching the live DB.

**Gate:** service unit tests on the built images, then this repo's full unit + e2e suite (age,
agriculture, education) on a local stack, before anything reaches sandbox-rc.


### A. Sandbox landing page and citizen list — `services/verifier-web/sandbox/`

Static ES module page using **the same UI as Anand's reference page** (COSS design system: red `#CF5947`, silver `#B5C7D1`, soft green `#F0FCF0`, black/white only; Public Sans only, self-hosted; flat, square, hairline borders; same header, hero, step blocks, footer). Tokens, fonts, logo, pattern and reference markup are saved in `docs/superpowers/specs/assets/coss/` (Kartheek, 14 Dec). Same `i18n.js` mechanism as `/verifier/` and `/try/`,
served at `/sandbox/`. `/` is left alone (in this repo it redirects to `/verifier/`; on the live host to `/console/`); the page's "Open the sandbox" links `/sandbox/` directly.

Content, in the page's order (mirrors the page's three parties and step numbers 1.1–3.3):
0. "Before you start": wallet APK download first, with install help.
1. The steps 1.1–3.3, each with ready / you do / look for, and the link it needs.
2. **Citizen list** (step 1): name, date of birth, age today, expected result at 16+ and 18+,
   wallet username, and the shared demo password. Banner: "Synthetic citizens. In a real
   deployment these records come from your national registry."
3. Downloads (step 3/4): wallet APK, mobile verifier APK, with "Android only; allow install
   from this source" help.
4. Web verifier link (step 4): `/verifier/?age=18` (or the page's default).
5. "Try another case": return to 1.1, pick the 16-year-old; try declining consent.

Usernames come from one committed file, `deploy/sandbox-citizens.json` (`[{citizenId, username, firstName, lastName}]`), read by both `bootstrap.sh` (to create the users) and age-issuer (to list them). No Keycloak admin credentials in a public-facing service.

This reverses the Iteration 01 note in `services/age-issuer/src/server.mjs:6-12` ("no longer … lists citizens") for the sandbox only: issuance still starts inside the wallet; the list is a sandbox reference card, not an issuer counter. Update that header comment.

Data source: new **public, read-only** age-issuer route `GET /sandbox/citizens` → nginx
`GET /api/sandbox/citizens`. Returns only seeded `AGE-` records that have a wallet login:
`{ citizenId, name, dateOfBirth, age, ageOver16, ageOver18, username }` plus
`demoPassword` from `DEMO_CITIZEN_PASSWORD`. Never `TRY-` records. Cached in memory for 60 s.
Exposing the demo password is deliberate and sandbox-only; the route is off unless
`SANDBOX_PUBLIC_CITIZENS=true` in `deploy/.env`.

### B. Seed and logins — `scripts/seed-age-citizens.sh`, `scripts/bootstrap.sh`, `deploy/keycloak/realm-age.json`

- Add `AGE-000008`, **aged 16** (computed DoB, like the existing `seed_aged` 15 and 17).
- Every listed citizen gets a Keycloak user with `citizenId` set: today only `meera, arjun,
  nikhil, sana` (+ `unmapped`) exist. Keycloak runs `--import-realm`, which skips an existing
  realm (`deploy/docker-compose.yml:209`), so editing `realm-age.json` will not reach sandbox-rc.
  `bootstrap.sh` creates missing users with `kcadm` (idempotent) from `deploy/sandbox-citizens.json`,
  and its password loop (`scripts/bootstrap.sh:552`, hard-coded today) reads the same file.
  `realm-age.json` gets the same users for fresh installs.
- `citizen.unmapped` is **not** listed (it's a negative test fixture).
- A daily cron on the host re-runs `seed-age-citizens.sh` so "turns 18 today/tomorrow" and
  the computed ages stay true.

### C. App builds and downloads — `scripts/build-wallet.sh`, `services/verifier-mobile`, nginx

- Wallet APK: `build-wallet.sh --issuer https://sandbox-rc.sunbird.org`, only the age issuer in
  its directory.
- Mobile verifier APK: `VERIFIER_USE_CASE=age VERIFIER_AGE_THRESHOLD=18`, base URL the sandbox.
- Signing: a **new sandbox release keystore** (generated once; kept out of git, on the host outside the repo and in the team password manager) for both APKs, so later updates install over earlier ones.
- Served by nginx from a host directory mounted read-only at `/downloads/`:
  `wallet.apk`, `verifier-mobile.apk`, `Content-Type: application/vnd.android.package-archive`.
- These are the page's `walletUrl` and `mobileVerifierUrl`.

### D. Usage counting — `services/verifier`

- On an age session's **first final state** (the same hook `recent.mjs` uses; age only, since
  the page is about age), increment `counts[day][country][flow]`, where `flow` =
  `{ channel: verifier|mobile|social|shop, threshold: 16|18, outcome }`. `outcome` is what the
  hook already sees (`FINAL` in `recent.mjs:11`): approved / denied (from `decided`),
  invalid (`rejected`), declined, cancelled. Sessions that expire unanswered are not counted
  (no new sweeper).
- `channel` is the session `site` parameter. Add `mobile` to `SITES` (`recent.mjs:9`) and send
  `&site=mobile` from the mobile verifier (`services/verifier-mobile/App.js:96`).
- `country`: lookup of `X-Real-IP` in the DB-IP table, else `ZZ`. nginx sets `X-Real-IP` from
  `$remote_addr`, overwriting any client-sent value. The IP is not stored, logged, or kept on
  the session.
- Persisted to a JSON file on a named volume (`/data/usage.json`), written at most every 60 s;
  days older than 30 are dropped on write.
- `GET /api/verifier/usage` returns the aggregate (no auth needed: it holds no personal data).
- nginx: confirm `X-Real-IP` reaches the verifier with the real client IP on sandbox-rc (real_ip
  config like dev's).
- Attribution line "IP geolocation by DB-IP" on the sandbox page (CC BY 4.0 requirement).

### E. Data retention

Matches the page's "synthetic only, kept 30 days":
- Seeded citizens are permanent synthetic fixtures (fine: they are the sandbox).
- Usage counts: 30 days (D).
- Verifier sessions and recent checks: in memory, already.
- `/try/` citizens: 2 h, already.
- Container/nginx access logs: rotate and keep ≤ 30 days (`logging` options in compose; nginx
  access log without query strings for `/api/verifier/` routes, or off).

### F. Deploy — `sandbox-rc.sunbird.org`

**Live host state (checked 14 Dec):** `sandbox-rc.sunbird.org` = `135.235.192.9`, plain nginx, `/verifier/`
already 200, `/` → `/console/`, which matches no local branch, so the host runs code not in this repo's
branches. **First step on the host (Kartheek provides SSH):** record its checkout, branch, local
diff and image tags; snapshot `deploy/.env` and Postgres/Keycloak volumes; then merge
`feat/age-sandbox` onto what the host actually runs (not a blind checkout), and deploy that.
Rollback = previous checkout + restore snapshots.


The host already serves this stack's education demos. Deploy by updating its checkout to
`feat/age-sandbox`, then `docker compose up -d --build`, `bootstrap.sh`, `seed-age-citizens.sh`,
copy APKs to the downloads directory, add the cron. Before: snapshot `deploy/.env` and DB
volumes; after: re-run the existing education/agriculture e2e checks to prove nothing regressed.

### G. Reference page edits (given to Kartheek as text changes for the page source)

- URL props: `sandboxUrl` = `https://sandbox-rc.sunbird.org/sandbox/`,
  `verifierUrl` = `https://sandbox-rc.sunbird.org/verifier/`,
  `walletUrl` = `https://sandbox-rc.sunbird.org/downloads/wallet.apk`,
  `mobileVerifierUrl` = `https://sandbox-rc.sunbird.org/downloads/verifier-mobile.apk`.
- "a laptop and an Android or iOS phone. No accounts to create; the demo wallet opens in the
  browser or installs from a link." → "a laptop and an Android phone. No accounts to create;
  the demo wallet installs from a link."
- "Source" link: point to the fork branch until upstream PR #4 merges, or keep upstream —
  Kartheek's call at publish time.

## Constraints

- Public internet: the new public routes are read-only; no free text echoed unescaped.
- Four languages for every new string (native-speaker review is already an open item).
- Existing `/verifier/`, `/try/`, education and agriculture flows and their tests keep working.
- Code on personal forks; no Claude co-author lines in commits.

## Verification

- Unit: citizen-list filtering (no `TRY-`, no `unmapped`, password only when flag on); usage
  counter (first-final-state only, 30-day prune, IP→country lookup incl. IPv6 → `ZZ` fallback
  if the table lacks it); seed age computation for the 16-year-old.
- E2E: sign-in issuance for AGE-000008 using the existing path in
  `tests/e2e/flow1-wallet-issuance.test.mjs` + `tests/e2e/lib/keycloak.mjs` (not
  `scripts/wallet.mjs`, which only does pre-authorised offers) → 18+ denied, 16+ approved.
- On a phone, against sandbox-rc, using only the page: adult approved; 16-year-old declined at
  18+; consent declined → verifier "declined". Mobile verifier APK, one approved run. Results in
  `docs/evidence/01-age/`.

## Left to the builder

- Layout and copy of `/sandbox/` within the four-language rule.
- Which existing citizens appear (all mapped `AGE-` ones by default).
- Exact cron time; log rotation sizes.
