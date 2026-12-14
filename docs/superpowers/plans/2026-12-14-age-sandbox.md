# Age Sandbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `sandbox-rc.sunbird.org` does exactly what the Age Assurance Reference page's "How to use the sandbox" (steps 1.1–3.3) says, on core services built from upstream `v2.1.1` plus our Authority changes.

**Architecture:** Core images rebuilt from `Sunbird-RC/sunbird-rc-core@v2.1.1` (`b0deb64f`) with the two Authority commits ported. The reference repo gains a static `/sandbox/` page, a public read-only citizen list on age-issuer, usage counting in the verifier, hosted APKs, and a deploy onto the existing sandbox host.

**Tech Stack:** Node 22 (`node:test`, no new npm deps), NestJS core services, Java registry (Maven), Docker Compose, nginx, Keycloak 26 (`kcadm`), Expo/React Native Android builds.

**Spec:** `docs/superpowers/specs/2026-12-14-age-sandbox-design.md`

**Repos:**
- Core: `/Users/kartheek/Documents/Workspace/Sunbird/Sunbird_RC/Fork/sunbird-rc-core` (remotes `origin` = upstream, `myfork` = `pallakartheekreddy/sunbird-rc-core-agri`)
- Reference: worktree `/Users/kartheek/Documents/Workspace/Sunbird/Sunbird_RC/Fork/ri-age-sandbox`, branch `feat/age-sandbox`

## Global Constraints

- Core base: `origin/v2.1.1` at `b0deb64f` exactly; only the Authority commits `a00145290` and `c57faa3b` (and their spec-alignment) on top.
- Image tags: `v2.1.1-b0deb64f-age.<N>` under `ghcr.io/pallakartheekreddy/`, pinned by digest in `deploy/env.example`.
- Four languages (EN/FR/PT/ES) for every new user-visible string.
- No new npm dependencies; no third-party analytics or tracking scripts.
- Never store or log IPs, names, DoBs, citizen IDs or transaction IDs for usage.
- `SANDBOX_PUBLIC_CITIZENS=true` is the only way the citizen list (with the demo password) is served.
- Existing `/verifier/`, `/try/`, education and agriculture flows and all current tests keep passing.
- Commits on personal forks; **no Claude co-author lines** (Kartheek, 26 Nov).
- Nothing touches `sandbox-rc.sunbird.org` until Task 2's local gate passes.

## Review Focus

1. **Shared demo password at scale:** many visitors sign in as the same citizen at once. Expect each wallet to get its own credential and nothing to break. Task 2 runs two concurrent sign-in issuances for one user.
2. **Unknown or IPv6 client address:** expect usage to count it under `ZZ`, never throw. Test in Task 5.
3. **Usage file missing, empty or corrupt at start:** expect a fresh count, not a crash loop. Test in Task 5.
4. **Seed re-run on the next day:** the 16-year-old must still be 16 and keep their login. Covered by `seed_aged`'s refresh, asserted in Task 3.
5. **Citizen list when the registry is down:** expect `503 {error:'registry_unavailable'}` and a page message, never a stack or an upstream message. Test in Task 4.

---

### Task 1: Core images from upstream v2.1.1 + Authority

**Files (core repo):**
- New branch `age-sandbox-core` off `origin/v2.1.1` (`b0deb64f`)
- Port: `services/oid4vc-service/src/claims/authority.claim-source.ts`, `authority-token.ts`, their specs, `claim-source.factory.ts`, `config/configuration.ts`

**Interfaces:**
- Produces: five images `ghcr.io/pallakartheekreddy/sunbird-rc-{core,identity-service,credential-schema,credentials-service,oid4vc-service}:v2.1.1-b0deb64f-age.1` and their digests

- [ ] **Step 1:** `git fetch origin v2.1.1 && git checkout -b age-sandbox-core b0deb64f`. Expected: `git log -1` shows `b0deb64f Merge pull request #401`.
- [ ] **Step 2:** `git cherry-pick a00145290 c57faa3b`. Resolve conflicts against upstream's claim-source factory and configuration, keeping upstream's behaviour and adding only the Authority source.
- [ ] **Step 3:** Confirm the other `age_verifier` commits marked `+` by `git cherry -v origin/v2.1.1 age_verifier` are behaviourally upstream. For each of authorization-code issuance, issuer-type refusal, over-disclosure, `ldp_vc` `@context` / `credential_definition`, and birthday expiry, grep upstream for the feature and read its spec. Write a table of the findings into the commit message of Step 5. Port any that are truly missing, as separate commits.
- [ ] **Step 4:** Run the service unit tests. `cd services/oid4vc-service && npm ci && npm test`. Repeat for `credentials-service`, `identity-service` and `credential-schema`. Expected: all pass. A failure caused by the port is fixed; a failure that predates it (also fails on `b0deb64f`) is noted, not fixed.
- [ ] **Step 5:** Commit. `git push myfork age-sandbox-core`.
- [ ] **Step 6:** Build the images for `linux/amd64`:
  - Registry: `make build`, or `cd java && ./mvnw clean install -DskipTests`, then the Makefile's `docker build`.
  - Each service: `docker build --platform linux/amd64 -t ghcr.io/pallakartheekreddy/sunbird-rc-<svc>:v2.1.1-b0deb64f-age.1 services/<svc>`.
  - Push all five and record the digests.

### Task 2: Pin v2.1.1 in the reference stack and pass the local gate

**Files (reference repo):**
- Modify: `deploy/docker-compose.yml` (registry/identity/credential-schema/credential image lines 81, 114, 143, 162; all `OID4VC_IMAGE` defaults)
- Modify: `deploy/env.example` (`RELEASE_VERSION` block line ~33, `OID4VC_IMAGE` block lines 63–75)
- Replace: `patches/oid4vc-service/*` with `git format-patch b0deb64f..age-sandbox-core`; update `patches/oid4vc-service/README.md` (base `v2.1.1@b0deb64f`, new tag, rebuild check)

**Interfaces:**
- Consumes: Task 1 image digests
- Produces: new env vars `CORE_IMAGE_REPO=ghcr.io/pallakartheekreddy` and `CORE_IMAGE_TAG=v2.1.1-b0deb64f-age.1@sha256:…` (one per image if the digests differ), used by every core service line

- [ ] **Step 1:** Replace the `ghcr.io/sunbird-rc/...:${RELEASE_VERSION:-v2.1.0}` and `OID4VC_IMAGE` defaults with the Task 1 images, pinned by digest. Expected: `grep -n 'v2.1.0' deploy/docker-compose.yml deploy/env.example` returns nothing.
- [ ] **Step 2:** Regenerate the patches and the README.
- [ ] **Step 3:** Run the local gate:
  - `docker compose -f deploy/docker-compose.yml down -v && up -d`
  - `scripts/bootstrap.sh`, then the three seed scripts
  - `npm run test:all`

  Expected: every unit and e2e test passes (age, agriculture, education).
- [ ] **Step 4:** Check the two known risks by hand:
  - **#407 ES256-only:** SD-JWT issuance to Paradym on a phone against the local stack (use `scripts/enable-https.sh` with a tunnel). The credential is accepted and `/verifier/?age=18` approves.
  - **Status-list change:** the education/agriculture `ldp_vc` issuance e2e passes (covered by Step 3; re-read the output for VC 2.0 errors).
- [ ] **Step 5:** Concurrency check (Review Focus 1): add `tests/e2e/flow1-wallet-issuance.test.mjs` → `test('two wallets signed in as the same citizen each get their own credential')`. Two concurrent sign-in issuances for `citizen.meera`, each holder-bound to its own key. Assert both `credential` strings are non-empty and their `cnf.jwk` thumbprints differ.
- [ ] **Step 6:** Migration rehearsal: on a copy of a sandbox-rc DB snapshot (taken in Task 9 Step 1, so this step runs then), start the new images against it. Expected: credentials-service / credential-schema / identity-service Prisma migrations complete; the existing education credentials still verify.
- [ ] **Step 7:** Commit `chore(deploy): run core services from upstream v2.1.1 (b0deb64f) + Authority`.

### Task 3: Sandbox citizens — one list, logins for all, a 16-year-old

**Files:**
- Create: `deploy/sandbox-citizens.json`
- Modify: `scripts/seed-age-citizens.sh:176` (add the 16-year-old)
- Modify: `scripts/bootstrap.sh:552` (password loop) + new user-creation block **after** the user-profile PUT (`scripts/bootstrap.sh:~572`; users created before the `unmanagedAttributePolicy` change lose `citizenId`)
- Modify: `deploy/keycloak/realm-age.json` (same users, for fresh installs)
- Test: `tests/unit/sandbox-citizens.test.mjs`

**Interfaces:**
- Produces: `deploy/sandbox-citizens.json` = `[{ "citizenId": "AGE-000001", "username": "citizen.meera", "firstName": "Meera", "lastName": "Nair" }, …]` for AGE-000001…AGE-000008. `citizen.unmapped` is **not** in it.

- [ ] **Step 1: Write the failing test** `tests/unit/sandbox-citizens.test.mjs`:
  - `test('lists AGE-000001 to AGE-000008, each once')`: ids equal `['AGE-000001',…,'AGE-000008']`.
  - `test('never lists the unmapped fixture or a TRY- record')`: no username `citizen.unmapped`, no id starting `TRY-`.
  - `test('every listed citizen is seeded')`: each `citizenId` appears in `scripts/seed-age-citizens.sh`.
  - `test('every listed citizen has a realm-age.json user with that citizenId')`.
  - `test('the 16-year-old is seeded with seed_aged so it stays 16')`: the seed script contains `seed_aged AGE-000008 16`.
- [ ] **Step 2:** `node --test tests/unit/sandbox-citizens.test.mjs`. Expected: FAIL (file missing).
- [ ] **Step 3:** Create the JSON (usernames for 5–8: `citizen.leela`, `citizen.alex`, `citizen.dana`, `citizen.priya`). Add `seed_aged AGE-000008 16 'Priya Sharma' 'Female' 'aged 16: APPROVED at 16+, DENIED at 18+'`. Add the users to `realm-age.json`.
- [ ] **Step 4:** In `bootstrap.sh`, after the profile PUT, loop over the JSON (`python3 -c` to emit `username citizenId first last`):
  - `kcadm create users -r age -s username=… -s enabled=true -s firstName=… -s lastName=… -s 'attributes.citizenId=["…"]'` when `kcadm get users -r age -q username=… --fields id` is empty.
  - Then `set-password`.
  - Replace the hard-coded loop at line 552 with this one, and keep `citizen.unmapped` in its own line.
- [ ] **Step 5:** Run the unit test (PASS). Then on the local stack, run `scripts/bootstrap.sh` twice. Expected: the second run reports "already present" for every user, and `kcadm get users -r age -q username=citizen.priya` shows `citizenId: ["AGE-000008"]`.
- [ ] **Step 6:** Commit `feat(sandbox): one citizen list, wallet logins for all, a citizen aged 16`.

### Task 4: Public read-only citizen list on age-issuer

**Files:**
- Create: `services/age-issuer/src/sandbox-citizens.mjs`
- Modify: `services/age-issuer/src/server.mjs` (route table ~line 102; header comment lines 6–12 noting the sandbox-only reversal)
- Modify: `services/age-issuer/src/registry.mjs` (reuse `findCitizen`; no new method unless needed)
- Modify: `deploy/docker-compose.yml` age-issuer: mount `./sandbox-citizens.json:/app/config/sandbox-citizens.json:ro`; env `SANDBOX_PUBLIC_CITIZENS`, `DEMO_CITIZEN_PASSWORD`
- Modify: `deploy/nginx/routes-citizen.conf` (add `location = /api/sandbox/citizens` → `http://age-issuer:4200/sandbox/citizens`, GET only)
- Modify: `deploy/env.example` (`SANDBOX_PUBLIC_CITIZENS=false` with a comment)
- Test: `tests/unit/age-sandbox-citizens.test.mjs`

**Interfaces:**
- Consumes: `deploy/sandbox-citizens.json` (Task 3); `deriveAgeClaims` from `age-claims.mjs`
- Produces: `GET /api/sandbox/citizens` → `200 { citizens: [{ citizenId, name, dateOfBirth, age, ageOver16, ageOver18, username }], demoPassword }`; `404 {error:'not_found'}` when disabled; `503 {error:'registry_unavailable'}` on registry failure
- Module: `export function sandboxEntry(record, mapping, now = new Date())` → one citizen object or `null`. `export function createSandboxHandler({ registry, mappings, password, enabled, now })` → `async () => ({status, body})`, cached 60 s.

- [ ] **Step 1: Write failing tests:**
  - `test('builds an entry with age and thresholds from the registry DoB')`: record `{citizenId:'AGE-000001', name:'Meera Nair', dateOfBirth:'1998-04-02'}`, now `2026-12-14`. Expect `age: 28, ageOver16: true, ageOver18: true, username: 'citizen.meera'`.
  - `test('a TRY- record yields null')`.
  - `test('disabled → 404 and no password in the body')`.
  - `test('registry throws → 503 registry_unavailable, no upstream message')` (Review Focus 5).
  - `test('a mapped citizen missing from the registry is skipped, not an error')`.
  - `test('second call within 60 s does not hit the registry')`.
- [ ] **Step 2:** `node --test tests/unit/age-sandbox-citizens.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement the module and add the `'GET /sandbox/citizens'` route. The server currently only reads bodies for POST, and GET handlers get `undefined`, which is fine.
- [ ] **Step 4:** Tests PASS; `npm run test:unit` all PASS.
- [ ] **Step 5:** Local stack: with `SANDBOX_PUBLIC_CITIZENS=true`, `curl -s localhost/api/sandbox/citizens | jq '.citizens|length'` → `8`. Unset → `404`. `curl -X POST localhost/api/sandbox/citizens` → not 200.
- [ ] **Step 6:** Commit `feat(age-issuer): read-only sandbox citizen list, off unless SANDBOX_PUBLIC_CITIZENS`.

### Task 5: Usage counting by country and flow

**Files:**
- Create: `services/verifier/src/core/geo.mjs`, `services/verifier/src/core/usage.mjs`
- Modify: `services/verifier/src/core/recent.mjs:9` (`SITES` gains `'mobile'`)
- Modify: `services/verifier/src/server.mjs` (create a counter next to `recent` at ~184; take `country` at session creation ~803 from `req.headers['x-real-ip']`, store only the code on the session; call `usage.record` next to both `recent.record` calls at 823/831; route `GET /usage`)
- Modify: `services/verifier/Dockerfile` (`ARG DBIP_MONTH`; download `https://download.db-ip.com/free/dbip-country-lite-${DBIP_MONTH}.csv.gz` to `/app/data/dbip-country.csv.gz` at build time)
- Modify: `deploy/docker-compose.yml` verifier: named volume `verifier-usage:/data`, env `USAGE_FILE=/data/usage.json`, `GEO_TABLE=/app/data/dbip-country.csv.gz`
- Test: `tests/unit/verifier-geo.test.mjs`, `tests/unit/verifier-usage.test.mjs`

**Interfaces:**
- `geo.mjs`: `export function parseCountryTable(csvText)` → sorted IPv4 ranges `{start:number,end:number,cc:string}[]`. `export function lookupCountry(table, ip)` → `'XX'` or `'ZZ'`. IPv6, malformed or missing → `'ZZ'`. `export async function loadCountryTable(path)` (gunzip with `node:zlib`) → table, or `[]` if the file is absent.
- `usage.mjs`: `export function usageCounter({ file, now = () => Date.now(), keepDays = 30 })` → `{ record(sessionId, session, body), snapshot(), flush() }`.
  - Same `FINAL` and first-time-only rule as `recent.mjs`.
  - Key: day `YYYY-MM-DD` (UTC) → `country` → `"${site}|${threshold}|${outcome}"` → count.
  - `outcome`: `body.state === 'decided' ? body.decision : body.state === 'rejected' ? 'invalid' : body.state`.
  - `flush()` writes JSON atomically (tmp file + rename), drops days older than `keepDays`. A timer calls it every 60 s.
- Route: `GET /api/verifier/usage` → `200 { days: { 'YYYY-MM-DD': { CC: { 'verifier|18|APPROVED': n } } } }`

- [ ] **Step 1: Write failing tests:**
  - geo: `lookupCountry` on a 3-range fixture returns the right code at the range start, middle and end; `'::1'` → `'ZZ'` (Review Focus 2); `'not-an-ip'` → `'ZZ'`; empty table → `'ZZ'`.
  - usage:
    - `test('counts a session once, at its first final state')`
    - `test('rejected is counted as invalid')`
    - `test('drops days older than 30 on flush')` (frozen `now`)
    - `test('a missing, empty or corrupt usage file starts from zero')` (Review Focus 3)
    - `test('the stored entry has no ip, sessionId, holder or claim values')`: the JSON contains none of the input session's other fields.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Binary search over the sorted ranges. The verifier logs nothing about the IP.
- [ ] **Step 4:** `npm run test:unit`. Expected: all PASS, including `verifier-recent.test.mjs` with `'mobile'` added.
- [ ] **Step 5:** Local: run one web check. `curl -s localhost/api/verifier/usage` shows `verifier|18|<outcome>: 1` under `ZZ` (private IP). Restart the verifier; the count survives.
- [ ] **Step 6:** Commit `feat(verifier): count age checks by day, country and flow; 30 days, no personal data`.

### Task 6: Mobile verifier reports its channel

**Files:**
- Modify: `services/verifier-mobile/App.js:96` (`sessionQuery: \`?threshold=${AGE_THRESHOLD}&site=mobile\``)
- Test: `tests/unit/mobile-verifier.test.mjs` (add `test('the age channel tells the verifier it is the mobile app')`, asserting the age `sessionQuery` contains `site=mobile`)

- [ ] **Step 1:** Add the test; run it. Expected: FAIL.
- [ ] **Step 2:** Make the change; run it. Expected: PASS. Then `npm run test:unit` all PASS.
- [ ] **Step 3:** Commit `feat(verifier-mobile): identify the mobile channel to the verifier`.

### Task 7: `/sandbox/` page, downloads and log retention

**Files:**
- Create: `services/verifier-web/sandbox/index.html`, `sandbox.js`, `sandbox.css`; strings in `services/verifier-web/i18n.js` under `sandbox.*`
- Copy from `docs/superpowers/specs/assets/coss/` into `services/verifier-web/sandbox/`:
  - `coss-tokens.css` verbatim
  - `fonts/public-sans-*.woff2` (variable font, `font-weight: 100 900`; self-hosted, no Google Fonts call)
  - `coss-logo.png`, `coss-pattern.svg`
- **UI = Anand's reference page.** Match `assets/coss/reference-page-shell.html` and `reference-sandbox-section.html`:
  - **Same header:** sticky white bar, `--silver-200` bottom border, COSS logo at 30px, uppercase 13px/600 nav with 0.08em tracking.
  - **Same red hero:** `--coss-red` with the pattern at 22% opacity, 1080px container, `88px 32px` padding.
  - **Section labels and headings:** 13px/600 uppercase overline with 0.16em tracking in `--silver-700`; red 600 headings.
  - **Same step layout:** 56px number column in red; party overline; the three READY FOR YOU (`--coss-green` fill) / YOU DO / LOOK FOR (`--silver-300` hairline) boxes.
  - **Flat:** square corners, no shadows.
  - **Same footer.**
  - **Citizen table:** hairline `--silver-300` rows like the page's Brazil PoC table (160px label column, red 600 labels).
  - **Buttons:** primary `--coss-red` fill with white 600 14px text and `10px 18px` padding; secondary `1.5px solid --coss-silver` on white.
  - **Language switch:** in the header's right side, styled like the nav links.
- No colour outside `coss-tokens.css`.
- Modify: `deploy/nginx/routes-citizen.conf`:
  - `location = /sandbox` → 301, then `location /sandbox/` (alias `/usr/share/nginx/html/verifier/sandbox/`)
  - `location /downloads/`: alias `/usr/share/nginx/html/downloads/`, `types { application/vnd.android.package-archive apk; }`, no listing
  - `access_log off` for `/api/verifier/` and `/api/sandbox/`
- Modify: `deploy/docker-compose.yml`:
  - nginx mounts `${DOWNLOADS_DIR:-./downloads}:/usr/share/nginx/html/downloads:ro`
  - a shared `x-logging` anchor (`driver: json-file`, `max-size: 10m`, `max-file: "3"`) on every service
- Modify: `.gitignore` (`deploy/downloads/`)
- Test: `tests/unit/sandbox-page.test.mjs`

**Interfaces:**
- Consumes: `GET /api/sandbox/citizens` (Task 4); files `/downloads/wallet.apk` and `/downloads/verifier-mobile.apk` (Task 8)
- Page order (the page's structure):
  - "Before you start": wallet APK, with Android install help
  - 01 Issuer: 1.1 citizen table (name, DoB, age, 16+/18+ expectation, username, demo password), 1.2 sign in and request
  - 02 Citizen & wallet: 2.1 accept
  - 03 Verifier: 3.1 `/verifier/?age=18` link + mobile verifier APK, 3.2 consent or decline, 3.3 result
  - "Try another case: return to 1.1, pick the 16-year-old; try declining"
  - Footer: "Synthetic citizens only" and "IP geolocation by DB-IP" (link `https://db-ip.com`)

- [ ] **Step 1: Write failing tests** (static-source checks, like `verifier-web-i18n.test.mjs`):
  - `test('every sandbox.* key exists in en, fr, pt and es')`
  - `test('the page renders steps 1.1, 1.2, 2.1, 3.1, 3.2, 3.3 in order')`: the ids appear in this order in `index.html`.
  - `test('citizen fields are set with textContent, never innerHTML')`: `sandbox.js` contains no `innerHTML`.
  - `test('links point to /downloads/wallet.apk, /downloads/verifier-mobile.apk and /verifier/')`
  - `test('a failed citizen fetch shows sandbox.citizensUnavailable')` (Review Focus 5, page side)
  - `test('sandbox.css uses no colour literal outside coss-tokens.css')`: every `#hex` and `rgb(` in `sandbox.css` is absent (colours via `var(--…)` only).
  - `test('the page loads no third-party font or script')`: no `http` URL in `index.html` `<link>`/`<script>` tags.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Build the page in Anand's reference UI as specified above (reuse `i18n.js`; no build step). `sandbox.css` uses only `var(--…)` tokens from `coss-tokens.css`.
- [ ] **Step 4:** Tests PASS; `npm run test:unit` all PASS.
- [ ] **Step 5:** Local:
  - `curl -sI localhost/sandbox/` → 200.
  - Put a dummy `deploy/downloads/wallet.apk`; `curl -sI localhost/downloads/wallet.apk` shows `Content-Type: application/vnd.android.package-archive`.
  - `curl -s localhost/downloads/` → 403 or 404, not a listing.
  - Open the page in a browser in all four languages. Compare it side by side with Anand's page (`Age Assurance Reference page - Age Assurance Reference.html`) at 1280px and 390px widths: header, hero, step blocks and footer must look the same. Screenshot both into `docs/evidence/01-age/`.
- [ ] **Step 6:** Commit `feat(verifier-web): /sandbox/ page following the reference page's steps 1.1–3.3`.

### Task 8: Signed APKs for the sandbox

**Files:**
- Modify: `scripts/build-wallet.sh`: sign the release APK when `SANDBOX_KEYSTORE`, `SANDBOX_KEYSTORE_PASSWORD`, `SANDBOX_KEY_ALIAS` are set; refuse with a message when only some are set
- Create: `scripts/build-verifier-mobile.sh`: `VERIFIER_USE_CASE=age VERIFIER_AGE_THRESHOLD=18`, base URL from `--base`, same signing variables
- Modify: `docs/deployment-and-demos.md` (one section: generate the keystore once with `keytool -genkeypair -alias sandbox -keyalg RSA -keysize 4096 -validity 10000`; store it outside the repo and in the team password manager)

- [ ] **Step 1:** Generate the keystore outside the repo (`~/sunbird-sandbox-keys/sandbox.jks`). Kartheek puts its password in the team password manager.
- [ ] **Step 2:** `scripts/build-wallet.sh --issuer https://sandbox-rc.sunbird.org`, with the signing variables set. Expected: `apksigner verify --print-certs` shows the sandbox certificate.
- [ ] **Step 3:** `scripts/build-verifier-mobile.sh --base https://sandbox-rc.sunbird.org`. Same check.
- [ ] **Step 4:** Copy both to `deploy/downloads/` as `wallet.apk` and `verifier-mobile.apk` (gitignored). Record their SHA-256 in `docs/evidence/01-age/README.md`.
- [ ] **Step 5:** Commit the script and doc changes (never the keystore or the APKs).

### Task 9: Deploy to sandbox-rc.sunbird.org

Needs SSH access from Kartheek. Each step records its output in `docs/evidence/01-age/runs/sandbox-deploy-2026-12.txt`.

- [ ] **Step 1: Inspect, don't change.**
  - Record `git -C <checkout> remote -v; git status; git log -1; git diff --stat`, `docker compose ps`, and the image digests.
  - Back up `deploy/.env` to `~/backup-2026-12-<date>/`.
  - Back up the DB: `docker compose exec db pg_dumpall` → `~/backup-…/db.sql`, plus a Keycloak realm export.
  - Copy `db.sql` locally for the Task 2 Step 6 rehearsal, and run that rehearsal before Step 2.
- [ ] **Step 2:** On the host, commit any uncommitted local changes to a branch `host-snapshot-<date>` and push it to the fork (this is why `/` → `/console/`). Merge `feat/age-sandbox` into it. Resolve conflicts keeping the host's behaviour for education and agriculture.
- [ ] **Step 3:** Set `SANDBOX_PUBLIC_CITIZENS=true` in the host `.env`; keep all existing values. Copy the APKs to the host's downloads directory.
- [ ] **Step 4:** Deploy and seed:
  - `docker compose pull && docker compose up -d --build`
  - `scripts/bootstrap.sh`, `scripts/seed-age-citizens.sh`, and the agriculture and education seeds
  - Expected: all containers healthy; bootstrap is idempotent (no new DIDs for existing issuers: compare `AGE_ISSUER_DID` before and after).
- [ ] **Step 5:** Add the cron: `17 0 * * * cd <checkout> && scripts/seed-age-citizens.sh >> ~/seed-age.log 2>&1` (00:17 UTC, after the UTC day turns).
- [ ] **Step 6:** Regressions: `npm run test:e2e` against the host, plus the existing education/agriculture evidence checks. Expected: all pass.
- [ ] **Step 7:** Rollback (only if Step 6 fails and can't be fixed quickly): check out the previous commit, restore `.env` and `db.sql`, `docker compose up -d`.

### Task 10: Phone run, evidence, page edits

- [ ] **Step 1:** On an Android phone, using only the reference page and `https://sandbox-rc.sunbird.org/sandbox/`:
  - (a) an adult citizen is approved at 18+ on the web verifier;
  - (b) AGE-000008 (16) is declined at 18+;
  - (c) declining consent shows "declined";
  - (d) one approved run on the mobile verifier APK.

  Screen-record each run. Afterwards `/api/verifier/usage` shows the four runs under the phone's country.
- [ ] **Step 2:** Write `docs/evidence/01-age/README.md`: the date, app versions, APK SHA-256s, core image digests and results.
- [ ] **Step 3:** Hand Kartheek the reference page edits:
  - `sandboxUrl` = `https://sandbox-rc.sunbird.org`. The page builds `verifierUrl = sandboxUrl + '/verifier/'` and today the "Open the sandbox" button links to `{{ verifierUrl }}`. Edit the page source to add `sandboxPageUrl: (this.props.sandboxUrl ?? 'https://sandbox.example.org') + '/sandbox/'` to `renderVals()` and point that button at `{{ sandboxPageUrl }}`, so visitors land on step 1.1 rather than on the verifier.
  - `walletUrl` = `https://sandbox-rc.sunbird.org/downloads/wallet.apk`
  - `mobileVerifierUrl` = `https://sandbox-rc.sunbird.org/downloads/verifier-mobile.apk`
  - Text: "a laptop and an Android or iOS phone. No accounts to create; the demo wallet opens in the browser or installs from a link." → "a laptop and an Android phone. No accounts to create; the demo wallet installs from a link."
- [ ] **Step 4:** Commit the evidence; push `feat/age-sandbox` to the fork.
