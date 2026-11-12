# LicenseGate → Unicis online implementation report

Prepared 2026-11-10. Scope: handoff phases A and B, local isolated acceptance only. **No production service, database, configuration, or customer license was changed. Offline issuance is not implemented.**

## 1. Source identity and iteration boundaries

| Item | Recorded value |
| --- | --- |
| Absolute repository path | `/Users/yaroslavbondarets/Prog/Freelance/Predrag/LicenseGate/licensegate` |
| Branch | `main` |
| Copied/base commit | `f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c` (2025-05-19) |
| Current HEAD | `f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c` |
| Implementation commit | None: implementation remains **uncommitted** in this working tree |
| Initial local changes | Only untracked `docs/`, containing the two supplied documents |
| Final local changes | Modified tracked implementation/build files and untracked extension, tests, Compose templates, and documentation listed below |
| Configured origin | `git@gitlab.com:unicis/licensegate.git` |
| Configured upstream | `https://github.com/DevLeoko/license-gate.git` |
| Cached remote refs | `origin/main` and `upstream/main` equal the copied commit |
| Remote/private status | URLs and cached refs verified locally; current remote heads, credentials/access and private visibility **not verified**; no push |

No applicable `AGENTS.md` was found in the repository or its ancestors. Read the supplied [handoff](../licensegate-issuer-handoff.en.md), [contract v1](../licensegate-contract-v1.en.md), root README/LICENSE, manifests, schema/migrations, admin flows and Docker configuration. Root LICENSE is Elastic License 2.0; backend package metadata says ISC (pre-existing inconsistency). Existing notices and history were preserved; no application dependency upgrade or lockfile change was made.

Iterations are separately reviewable without inventing an implementation commit:

1. **A — baseline:** [phase-a-baseline.en.md](phase-a-baseline.en.md), with independent [phase-a-baseline.patch](phase-a-baseline.patch). Baseline API/frontend images were built and run before applying the extension. The final patch also incorporates the reviewed Docker-context/template fix and public build-ARG forwarding.
2. **B — online extension:** [phase-b-online-api.patch](phase-b-online-api.patch), applied after A. This contains the source, migration, administration, documentation schema, tests and optional deployment override. Fixtures and this report are companion artifacts.

Both patches pass sequential `git apply --check` against an extracted copy of the base (B checked after A). No git commit, branch switch, history rewrite or deployment was performed.

## 2. Implemented and outstanding

Implemented: additive typed entitlement data; explicit owner-authorized issuance/backfill; immutable team/hosting/key for configured licenses; transactional revision maintenance across shared REST/tRPC/UI mutations; strict body-only online verification; complete Ed25519 JWS responses for VALID and all five definitive denials; dedicated secret-file signer and public-key export; updated generated OpenAPI/routes; isolated database, Docker and interoperability tests.

**Tested:** baseline/final Docker builds and normal startup; additive migration over seeded native records; schema comparison; native endpoints including RSA challenge and scope validation; new HTTP/signing/admin scenarios; existing Unicis verifier interoperability. Details and limits appear in section 7.

**Code-reviewed only:** secret handling/redaction coverage outside explicitly exercised errors; future deployment override and key-rotation procedure; supported mutation-path inventory; immutable binding enforcement outside tested scenarios. No SQL trigger is installed: direct SQL, another application version or other external writers bypass application invariants and are unsupported for active entitlement administration.

**Unverified / remaining:** deployed source parity, production configuration/account/database history, production image/proxy/volume/backup/restore facts, real HTTPS interoperability at the deployed issuer, actual production key distribution and coordinated enablement. Full frontend type-check remains failing on existing issues. Manual browser UI interaction was not exercised. Offline export/issuance, Unicis management/enforcement/billing and production deployment remain outside this change.

No redacted deployed configuration was supplied during this work. Hostnames `https://licensegate.soc.unicis.tech` and `https://licensegate-api.soc.unicis.tech` do not identify deployed code. Missing facts are:

- Actual Compose files/overrides, environment **names and redacted values**, build contexts/args, source checkout/revision and local patches.
- Running image tags **and immutable digests**, CPU platform, runtime versions and deployed MySQL version/collation.
- Actual schema and `_prisma_migrations` history (the copied Compose uses `db push`), database volume identities/mounts, backup scope and a tested restore procedure.
- Proxy/TLS/body limits/request logging/rate limits, issuing account's native decimal ID, signing-secret provisioning and deployment/rollback owner.

Independent development used the explicitly provisional base above; no claim of production equivalence is made.

## 3. Changed files

| File(s) | Purpose |
| --- | --- |
| `backend/Dockerfile`, `frontend/Dockerfile` | Digest-pinned base images, `npm ci`, backend Prisma generation/compilation; public-only frontend build args |
| `.dockerignore`, `backend/.dockerignore` | Allowlisted image contexts; exclude dependencies/env secrets/private-key files; retain required backend `.env.example` |
| `docker-compose.yml` | Forward existing PUBLIC_* values as frontend build args; existing DB/proxy/start command retained as evidence, not approved rollout |
| `docker-compose.test.yml` | Disposable MySQL/API/frontend, loopback ports, tmpfs DB, no production mounts or external networks |
| `docker-compose.unicis.example.yml` | Review-only override: immutable app images, explicit signer secret/environment, no implicit application-start migration/db push |
| `.env.docker.example`, `backend/.env.example` | Commented optional issuer settings and secret-path/image examples |
| `backend/package.json` | Backend check, integration/interoperability and public-key export commands |
| `backend/prisma/schema.prisma` | `UnicisEntitlement` relation and typed hosting/tier enums |
| `backend/prisma/migrations/20261110000000_unicis_entitlement/migration.sql` | Additive table, cascade FK, positive revision and team-length CHECK constraints |
| `backend/src/controller/license.controller.ts` | Shared owner-authorized configuration/renewal, row locking, validation, atomic revision changes and entitlement reads |
| `backend/src/routers/license-schema.ts` | Typed strict nested admin entitlement input |
| `backend/src/routers/public/license.controller.ts` | REST entitlement documentation; explicit partial PATCH schema preserving omitted values/nullability |
| `backend/src/routers/public/unicis.controller.ts` | New documented signed online endpoint |
| `backend/src/unicis/schema.ts` | Closed request/typed-data rules, limits, finite-expiry and native-restriction checks |
| `backend/src/unicis/signer.ts` | Dedicated Ed25519 secret-file loading, fixed protected header, bounded compact JWS signing |
| `backend/src/unicis/verify.ts` | Ownership/exact-key lookup, consistent DB snapshot, authoritative result/payload construction |
| `backend/src/unicis/http.ts` | 32 KiB raw UTF-8 boundary, duplicate/extra-field rejection, media validation, safe errors/no-store |
| `backend/src/unicis/public-key.ts` | Local operator public trust-map export; no HTTP key-discovery endpoint |
| `backend/src/app.ts`, `backend/src/index.ts` | Testable app factory; normal startup retains dotenv-safe and native replenishment timer |
| `backend/src/utils/tsoa-response-error.ts` | Sanitize error logging/details; handle Zod admin validation as 422 |
| `backend/src/tsoa-generated/routes.ts`, `open-api.json` | Regenerated route and API schemas; no key-bearing request/response examples |
| `frontend/src/lib/components/editors/license-editor/LicenseEditor.svelte` | Explicit Unicis configuration checkbox, team/hosting/tier inputs and immutable binding/key controls |
| `frontend/src/routes/(app)/licenses/[id]/edit/+page.svelte` | Preserve locked binding state and submit only writable entitlement fields |
| `backend/tests/database-guard.cjs` | Require explicit matching disposable MySQL URLs; refuse other hosts/names |
| `backend/tests/baseline.cjs` | Seed synthetic native records and compare whole-record hashes before/after migration |
| `backend/tests/unicis.test.cjs` | Real MySQL + HTTP + signing + admin/native compatibility tests; export public fixtures |
| `backend/tests/interop.cjs` | Read-only execution of existing Unicis verifier against actual issuer response bundle |
| `docs/unicis/phase-a-baseline.en.md`, `phase-a-baseline.patch`, `phase-b-online-api.patch` | Iteration evidence/review boundaries |
| `docs/unicis/fixtures/README.md`, `online-responses.json`, `unicis-verifier-result.json` | Synthetic signed responses, exact verification contexts/public key, cross-repository results |
| `docs/unicis/validation/README.md`, `host-tests.tap`, `docker-tests.tap`, `interop.txt`, `source-image-check.json`, `checks.json` | Measured verification evidence |
| `docs/unicis/licensegate-implementation-report.en.md` | This return handoff |

The two supplied files under `docs/` were retained unchanged and remain untracked inputs, not protocol edits. Lockfiles, native RSA keys and existing migrations were not changed.

## 4. Exact implemented online endpoint

`POST /v1/unicis/licenses/verify`, HTTPS required when deployed. No admin API key, session or redirect is required. JSON request and JSON response each have a maximum **32768 bytes**. Requests must be uncompressed UTF-8 `application/json` (an explicit UTF-8 charset is allowed). Query parameters are rejected. Responses set `Cache-Control: no-store` and `Pragma: no-cache`.

Closed request, **exactly these six properties**:

```json
{
  "schemaVersion": 1,
  "accountId": "5",
  "licenseKey": "TEST_ONLY_EXAMPLE_NOT_A_CUSTOMER_KEY",
  "teamId": "team-example",
  "hostingType": "saas",
  "nonce": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
}
```

`accountId`: 1–64 decimal digits, exactly matching the configured issuing account. This request example does not identify the real issuing account. Native IDs are decimal integers, distinct from the existing dashboard's offset hexadecimal ID.

`licenseKey`: exact case-sensitive string, 1–1024 UTF-8 bytes. `teamId`: case-sensitive 1–256 characters under the same JavaScript string-length rules as Unicis. `hostingType`: exactly `saas` or `selfhosted`. `nonce`: canonical unpadded base64url encoding of 32 bytes, exactly 43 characters; the caller generates a fresh random nonce per attempt. Duplicate member names, including escaped duplicates, extra properties (tier/expiry/features included), wrong types, invalid encoding and invalid sizes are rejected.

Lookup is constrained to the configured/request-matching native owner. An exact JavaScript credential comparison follows MySQL lookup because the inherited native key collation is case/accent insensitive. No key normalization occurs; a case/collation-equivalent different key cannot grant access. Positive account claims come from verified native ownership, represented by the fixed matching account configuration; absent-key denials use that configured account authority. Arbitrary caller accounts are not signed.

Every authoritative outcome returns **HTTP 200, exactly**:

```json
{ "token": "<compact JWS>" }
```

Protected header has exactly `alg`, `kid`, `typ`:

```json
{ "alg": "Ed25519", "kid": "<configured-key-id>", "typ": "unicis-license-online+jwt" }
```

Native `crypto.sign(null, transmittedHeaderAndPayloadSegments, dedicatedEd25519Key)` signs UTF-8 JSON segments with canonical unpadded base64url. The identifier follows [RFC 9864 section 2.2](https://www.rfc-editor.org/rfc/rfc9864.html#section-2.2); native signing uses the [Node crypto API](https://nodejs.org/docs/latest-v20.x/api/crypto.html#cryptosignalgorithm-data-key-callback). It does not substitute `EdDSA` or use native account RSA material.

Positive payload has exactly this shape (illustrative timestamps/IDs):

```json
{
  "schemaVersion": 1,
  "iss": "https://licensegate-api.soc.unicis.tech",
  "aud": "unicis-platform",
  "accountId": "5",
  "purpose": "online-verification",
  "iat": 1794182400,
  "exp": 1796774400,
  "jti": "<fresh-UUID>",
  "nonce": "<validated-request-nonce>",
  "request": { "teamId": "team-example", "hostingType": "saas" },
  "result": "VALID",
  "license": {
    "id": "<native-license-ID-as-string>",
    "revision": 1,
    "teamId": "team-example",
    "hostingType": "saas",
    "tier": "PREMIUM",
    "expiresAt": 1796774400
  }
}
```

Tier can also be `ULTIMATE`. Binding/tier/revision/activity/expiry come exclusively from stored issuer data. `iat`/`exp`/`expiresAt` are integer UTC Unix seconds within 0–253402300799. Success requires `exp === license.expiresAt > iat`; `jti` is a fresh random UUID, never a key. No customer key, personal information or admin credential enters claims.

A definitive denial uses **the identical closed top-level schema**, signed nonce/request/common claims, but `license: null`, one result below, and `exp = iat + UNICIS_MAX_RESPONSE_AGE_SECONDS` (default 60), including expired native licenses.

| Signed result | Exact condition / priority |
| --- | --- |
| `NOT_FOUND` | No exact key owned by the configured issuing account; also deleted key or a key existing only under another owner |
| `UNCONFIGURED` | Matching native record lacks valid typed entitlement data/revision or a finite whole-second native expiry; no inference from scope/metadata |
| `BINDING_MISMATCH` | Configured supported record's stored team or hosting differs from the validated request |
| `NOT_ACTIVE` | Matching configured/bound record is inactive |
| `EXPIRED` | Matching configured/bound active record has expiry `<= iat` |
| `VALID` | All preceding checks passed; finite future expiry and supported paid tier |

Priority after lookup is configuration → unsupported native restrictions → binding → activity → expiry → VALID. Contract v1 does not specify precedence when several denial conditions overlap; this order is explicit and tested for the independent cases. An unsupported native restriction produces **503**, before any grant or definitive denial, as explained below.

All application-level non-200 responses are unsigned safe errors, **not** revocation proofs:

| HTTP | JSON body | Conditions |
| --- | --- | --- |
| 400 | `{"error":"invalid-request"}` | Malformed/duplicate/extra/invalid JSON fields or encoding, query parameters, or requested account differs from configured account |
| 405 | `{"error":"method-not-allowed"}` | Method other than POST; `Allow: POST` |
| 413 | `{"error":"request-too-large"}` | Raw body exceeds 32768 bytes |
| 415 | `{"error":"unsupported-media-type"}` | Non-JSON, non-UTF-8 declared charset, or compressed content |
| 503 | `{"error":"verification-unavailable"}` | Disabled/missing/invalid signer configuration, unsupported native restriction, database/signing/internal failure |

Unexpected subpaths retain 404 (the boundary returns `{"error":"not-found"}` for subpaths it handles). Node/proxy-level malformed HTTP, transport errors and upstream failures remain transport failures, not signed license states. This new route has no new native verification Log entry or validation-point consumption. Existing native verification behavior remains on its original endpoints.

## 5. Data model, migration and operator setup

New table `UnicisEntitlement`: `licenseId` integer PK/FK to native License with cascading delete; `teamId VARCHAR(256)`; `hostingType ENUM('saas','selfhosted')`; `tier ENUM('PREMIUM','ULTIMATE')`; `revision INTEGER DEFAULT 1`. Table collation is `utf8mb4_bin`; revision CHECK is 1–2147483647 and team-length CHECK is 1–256. Existing User, License, Log and ApiKey tables/values are unchanged.

Migration: `20261110000000_unicis_entitlement`. Existing records receive **no automatic entitlement/backfill**. A missing record remains valid for legacy APIs but produces signed UNCONFIGURED through this protocol.

Both REST administration (`POST /admin/licenses`, `PATCH /admin/licenses/{licenseId}` using existing owner API key) and UI/tRPC accept optional:

```json
{
  "unicisEntitlement": {
    "teamId": "<authoritative-platform-team-ID>",
    "hostingType": "saas",
    "tier": "PREMIUM"
  }
}
```

Create/configure with an explicit finite native `expirationDate` aligned to whole UTC seconds and no native restrictions. Only the authenticated native owner may mutate that license. UI configuration is opt-in; renewal retains the same native ID, key, team and hosting. Revision is server-owned and cannot be supplied in nested admin input.

For each existing license:

1. Confirm its native issuing owner and platform team's authoritative ID/hosting with the deployment owner; do not derive these from browser metadata, names or scope.
2. Review native scope/IP/validation-point restrictions. Explicitly clear them only after confirming they are not required by another integration; otherwise use a separate appropriate unrestricted license and coordinate the platform credential change. No automatic restriction removal occurs.
3. Set finite whole-second expiry, paid tier and immutable team/hosting using the authenticated editor or PATCH. Initial entitlement revision is 1. Existing native unconfigured/unlimited licenses stay untouched until this action.
4. Verify with a fresh nonce and the Unicis trust/context configuration; only then activate its key in Unicis.
5. Renew through PATCH/UI on the same key/ID; tier, expiry and activity remain editable. Binding/key changes and entitlement removal are rejected for configured licenses.

Shared updates run in one transaction: lock the native license row, check ownership, validate, update native data and increment entitlement revision **once** if tier, expiry or activity changed. A no-op or notes/name update does not increment it. Concurrent authority edits serialize. Revision overflow rejects the transaction; delete cascades entitlement and yields NOT_FOUND afterwards. Native point-replenishment/decrement paths cannot affect configured licenses because validation-point restrictions are prohibited. Direct SQL and old application writers are outside this guarantee; do not use them for authority edits.

Before migration on any real deployment, determine whether schema was managed by `db push` or migrations. For a nonempty database without matching migration history, restore a backup into isolation, compare the complete baseline schema, and have the deployment owner baseline only the genuinely existing migrations before applying the additive one. Do **not** blindly run migrate deploy, db push, reset or migration resolve against production. Only MySQL 9.0.1 was exercised here; deployed server/CHECK/DDL compatibility remains unverified.

## 6. Configuration and public-key distribution

Issuer settings are optional/commented in examples, server-only, and loaded lazily on the first valid verification attempt. Failed configuration returns 503 without taking down native APIs. Successful signer configuration/key is cached for that process; changes/rotation require restarting all issuer replicas.

| Setting | Format / behavior |
| --- | --- |
| `UNICIS_ONLINE_ENABLED` | Exactly `true` enables signing; all other/missing values disable it |
| `UNICIS_ISSUER` | Exact case-sensitive HTTPS issuer string, 1–256 chars; no credentials/query/fragment. Production contract value: `https://licensegate-api.soc.unicis.tech` |
| `UNICIS_ACCOUNT_ID` | Canonical positive decimal native MySQL account ID, <=2147483647; not a dashboard hex ID, secret or admin API key |
| `UNICIS_SIGNING_KEY_ID` | Nonempty case-sensitive key ID, 1–100 chars; must match the platform's trusted map |
| `UNICIS_SIGNING_PRIVATE_KEY_FILE` | Path to a readable mounted dedicated Ed25519 PKCS#8 PEM private key; no private key string/JSON/raw key in environment |
| `UNICIS_MAX_RESPONSE_AGE_SECONDS` | Positive decimal integer 1–60, default 60; signed-denial deadline only. Configure Unicis's maximum response age to at least this value |
| `LICENSEGATE_API_IMAGE`, `LICENSEGATE_WEB_IMAGE` | Review-template variables: registry image references including `@sha256:<reviewed-digest>` |
| `UNICIS_SIGNING_PRIVATE_KEY_HOST_FILE` | Review-template variable: protected host file mounted at `/run/secrets/unicis-ed25519.pem` |

The last three belong to `docker-compose.unicis.example.yml`, not the application protocol. Native existing environment names remain required by dotenv-safe as before. No new offline setting or endpoint is implemented.

Generate a **new dedicated** key on issuer infrastructure using protected operator procedures, for example `openssl genpkey -algorithm ED25519 -out /protected/path/unicis-ed25519.pem` with restrictive file permissions. Derive public SPKI PEM with `openssl pkey -in /protected/path/unicis-ed25519.pem -pubout`. Do not copy native account RSA material or private entitlement material to Unicis.

With the `UNICIS_*` variables explicitly supplied in the operator process, from backend run `npm run unicis:public-key`. Its final output is a JSON map `{ "<kid>": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n" }`. The command does not itself load `.env`; use explicit environment provisioning. There is no unauthenticated key publication endpoint and no token-selected key fetching.

Pass only this public map and exact issuer/account/key ID to the Unicis owner. Set its `LICENSEGATE_PUBLIC_KEYS`, `LICENSEGATE_ISSUER`, `LICENSEGATE_USER_ID`, HTTPS API origin `LICENSEGATE_BASE_URL`, and explicit `DEPLOYMENT_MODE` as described in the shared contract. Unicis encryption credentials remain solely in Unicis and are not issuer settings.

Rotate by first adding the new public key alongside old trusted IDs in Unicis, then switching the issuer's dedicated key/kid consistently across replicas, then refreshing/replacing persisted proofs before removing old trust keys. Retain protected signing-key backups independently of the DB and preserve the corresponding public trust history. Prove this operational procedure before production; it was not executed here.

## 7. Commands and measured validation

All database traffic was to a disposable Docker MySQL 9.0.1 database named `licensegate_test_unicis`, loopback host port 33316 / internal service `db`, tmpfs storage, project `licensegate-unicis-test`. No default application `.env` database URL was used. Test commands require BOTH `DATABASE_URL` and `UNICIS_TEST_DATABASE_URL` equal, database name matching `licensegate_test_[a-z0-9_]+`, and host `127.0.0.1`, `localhost`, or isolated Compose `db`. Tests reject other inputs; never use `db` outside this disposable setup.

From repository root:

```sh
npm --prefix backend ci
npm --prefix backend run prisma-gen
npm --prefix backend run tsoa-gen
npm --prefix backend run check

docker compose -p licensegate-unicis-test -f docker-compose.test.yml build api web
docker compose -p licensegate-unicis-test -f docker-compose.test.yml up -d db
# Wait for db to be healthy, then start app containers without recreating the tmpfs DB:
docker compose -p licensegate-unicis-test -f docker-compose.test.yml up -d --no-deps api web
```

The isolated API command runs `prisma migrate deploy` before normal start. This is for disposable tests only. Image build never connects to a database; the future deployment override removes migration/db push from ordinary application startup.

From backend, using only the explicit synthetic local URL:

```sh
export DATABASE_URL='mysql://root:local-test-only@127.0.0.1:33316/licensegate_test_unicis'
export UNICIS_TEST_DATABASE_URL="$DATABASE_URL"
npm run test:unicis
UNICIS_PLATFORM_PATH=/absolute/path/to/unicis-platform npm run test:unicis-interop
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
```

For the recorded phase A→B migration check, the phase A image first applied only the two original migrations; `node tests/baseline.cjs seed` then created synthetic account/license/RSA/API-key/log records and retained only their SHA-256 snapshot under `/private/tmp`. After deploying the new migration, `node tests/baseline.cjs check` verified complete record equality and no automatic backfill. Run seed only on a fresh disposable DB; it refuses collisions through unique records. The baseline helper's fixed snapshot path is for this local workflow, not a production backup utility.

The container suite was also run with `docker run --rm --network licensegate-unicis-test_default`, both database URLs explicitly set to `mysql://root:local-test-only@db:3306/licensegate_test_unicis`, and `docs/unicis` mounted at `/docs/unicis` for **public test fixture output**; command `licensegate-unicis-api:test npm run test:unicis`. It generates private signing material only in its temporary directory and removes it in cleanup.

Measured results (artifacts under [validation](validation/README.md)):

| Check | Result / scope |
| --- | --- |
| Backend Prisma generation, tsoa generation, TypeScript compilation | PASS, local and during Docker build |
| Phase A API + frontend Docker builds | PASS, before extension migration; native API VALID and frontend HTTP 200 |
| Migration over populated baseline | PASS; only the additive migration applied; native whole-record hashes including RSA material unchanged |
| Migrated MySQL schema → Prisma model diff | PASS: `No difference detected`, exit 0 (explicit CHECK behavior separately tested) |
| Host integration suite, Node 22.15.0 | PASS: 12/12 tests, 0 failures |
| Final image integration suite, pinned Node 20.20.2 | PASS: 12/12 tests, 0 failures |
| Final normal Docker entrypoint | PASS: required `.env.example` present, API starts, no pending migration; native verification still VALID; frontend HTTP 200 |
| Disabled/unprovisioned signer at normal entrypoint | PASS: valid new request safely returns 503 `verification-unavailable`, native verification remains functional |
| Public-key export CLI | PASS: generated ephemeral Ed25519 key, exact public map, no private-key output |
| Existing Unicis verifier | PASS: 16/16 actual signed HTTP responses; all five denial results included; replay/wrong binding/wrong nonce/unknown kid rejected for each |
| Original phase A API after additive migration | PASS: native VALID; evidence for application rollback with extension table retained |
| Embedded API source parity | PASS: source/config hashes compared with working tree; see `source-image-check.json` |
| Full frontend `npm run check` | **FAIL:** baseline 60 errors/23 warnings, implementation 55 errors/23 warnings; normalized file+message comparison found no newly introduced diagnostic |
| Frontend production build | PASS; existing accessibility/Browserslist/chunk warnings remain |
| Sequential A/B patches; `git diff --check` | PASS |

The frontend baseline comparison used extracted base source and the same installed locked dependencies/generated Prisma client. Existing diagnostics include incompatible locked tRPC client/server types, backend imports under frontend compiler options and pre-existing Svelte issues. This comparison is not a clean frontend type-check and does not replace manual browser acceptance. No unrelated dependency upgrade was attempted.

The first integration attempt exposed PATCH default-null behavior; explicit partial input fixed it. The final normal-start check exposed missing `.env.example` after Docker-context hardening; retaining that required **non-secret template** fixed startup. Both fixes were rechecked; no final success claim relies only on image compilation.

Local final image IDs (local image configuration IDs, **not published registry digests**):

- Baseline API: `sha256:a13ed1d38a3346899fc9914c0d6650a175343fb3fd58eb5a62c393e15fb31cfa`.
- Baseline frontend: `sha256:48629e49845e30fe01d7f8cbb005869dcc995d29b2a899ef33fc7367ec9759ab`.
- Final API: `sha256:7ee62c77d80759a8c104a054bf537820440be609c2a09a2d89f12c92ecafee81`.
- Final frontend: `sha256:6d48781d703b2454787e5e6e5fe43106c5c9f988c6d5754cfa518d1a6d39b1b4`.

Pinned input images: Node `20.20.2-bookworm@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`, existing nginx `1.19-alpine@sha256:07ab71a2c8e4ecb19a5a5abcfb3a4f175946c001c8af288b1aa766d67b0d05d2`, isolated MySQL `9.0.1@sha256:92dc869678019f65d761155dacac660a904f6245bfe1b7997da0a73b2bfc68c9`. This pins build inputs within the inherited major stack; it is not a security certification or bit-for-bit image reproducibility claim. The original Compose's moving Caddy tag remains unapproved deployment evidence.

## 8. Unicis compatibility and signed evidence

Existing local Unicis checkout was found at `/Users/yaroslavbondarets/Prog/Freelance/Predrag/Website/website-new/unicis-platform`, branch `licensegate`, HEAD `6512d2c6ea2079b094812bec383477fb62e34751`. It already had documentation changes; none were made by this work. The actual verifier and encoding source hashes, status and response-bundle hash are recorded in [unicis-verifier-result.json](fixtures/unicis-verifier-result.json).

[online-responses.json](fixtures/online-responses.json) contains **actual modified issuer HTTP responses**, not tokens independently forged by a fixture helper. Last generation was inside the final API Docker image against disposable licenses, with test issuer `https://issuer.example.test`, synthetic owner `700002`, key ID `issuer-test-only-1` and a newly generated ephemeral key. It includes Premium SaaS, Ultimate SaaS/self-hosted, renewal revisions, exact-key failures, all five denials, and request/receipt contexts. Only public signing material remains; synthetic raw test keys are clearly labeled `TEST_ONLY_*`.

`npm run test:unicis-interop` directly imports the existing platform `createLicenseVerifier` without modifying its source or invoking its build/database. It verifies every response using the exact saved nonce/team/hosting/credential/start/receipt context and matching public map, then checks replay and invalid context/key rejection. Saved online proofs are stale at a later wall clock; **historical context is intentional for fixture replay**, not permission to accept stale live responses. The platform source/bundle hashes make this result reproducible and attributable.

Before enabling real online requests, repeat with fresh requests from an actual authenticated Unicis server context over the final HTTPS origin, the real configured issuer/account and trusted production public key. Check TLS/proxy limits, signed denials, same-key renewal/tier/activity changes, and one-time nonce handling end to end. Keep `LICENSEGATE_ALLOW_NETWORK=false` until issuer deployment/configuration/trust/HTTPS acceptance are complete. This local run does not prove production TLS/network/runtime integration or the platform's full storage/worker lifecycle against a deployed issuer.

## 9. Deviations, limits and coordination questions

**No wire-schema, algorithm, signed-result-code, audience/purpose, expiry-equality or binding deviation was introduced.** The supplied contract files were not edited. Offline signing/export was not added.

Explicit implementation choices/limits for review:

- **Native restrictions:** v1 has no scope/IP/validation-point result mapping. Configuration refuses these restrictions; an externally introduced restriction on an already configured record returns unsigned 503. This prevents bypassing native restrictions or inventing a denial code. Unicis treats it as unavailable verification; an existing previously verified grant may remain only within its configured grace/expiry. Confirm whether any intended license requires native restrictions. Supporting them needs a separately agreed mapping and corresponding consumer change, or explicit separate license issuance.
- **Single issuing account per process:** a different requested account receives 400; keys are never searched globally. This matches the platform's single configured issuing account. Confirm its decimal ID before provisioning.
- **Whole-second finite expiry:** existing unlimited or millisecond-bearing native expiries need explicit operator adjustment before configuration. They return UNCONFIGURED otherwise. No hidden truncation or perpetual entitlement is issued.
- **Short-denial setting:** this issuer accepts 1–60 seconds (default 60), a conservative configuration bound, while the current platform verifier permits larger configured maxima. No consumer change is needed for this implementation; agree any increase before using it.
- **Mutation scope:** all current shared REST/tRPC/UI authority updates maintain revision; there are no DB triggers. Freeze authority writes during rollback/old-version coexistence and prohibit direct SQL entitlement edits. A mixed deployment containing old writers is not validated.
- **Legacy compatibility details:** admin responses add optional entitlement data; sanitized validation error `details` is now a generic string rather than raw received values, and invalid Zod admin input returns 422. Error status/envelope conventions and native verification endpoints/RSA/restrictions are retained. If a client depends on detailed validation internals, it must adapt to sanitized details; those details cannot safely carry submitted keys.
- **Operations/frontend:** deployed baseline/backups/real HTTPS are unverified; full frontend type-check and manual browser acceptance remain open. Existing nginx/Node/application major versions were retained, not upgraded or security-audited. The public verification route adds no application-level request throttle; confirm deployment ingress protections/log redaction before enabling traffic.

Questions for release owners: supply deployed facts listed above; confirm issuer account, production key ID/public map and secret mount; approve native restriction handling and explicit backfill per license; select matching timing settings; resolve/accept inherited frontend diagnostics and perform browser validation; agree rollout/rollback owner, admin write freeze and backup restoration evidence. None requires silently changing the implemented v1 payload.

## 10. Future deployment and rollback (instructions only, not executed)

1. Confirm deployed source/config/images/database facts. Capture protected backup of all native data, account RSA keys and configuration, plus separate signing-key custody; test restoration in isolation. Compare restored schema and migration history with this provisional base.
2. Review both iteration patches, resolve inherited frontend acceptance, build reviewed app images from a recorded implementation revision, publish **only after authorization**, and record actual registry digests/platform. The local image IDs above are insufficient deployment references.
3. Reconcile migration history on the restored copy first. Test the additive migration against that copy, including native endpoints and constraint behavior. Confirm the deployed MySQL version supports the actual SQL. Never use the copied Compose's automatic `db push` as the rollout migration path.
4. Keep Unicis outbound licensing disabled. Provision the dedicated Ed25519 secret on issuer infrastructure, distribute only public trust/configuration to Unicis, and prepare consistent settings across replicas. Review `docker-compose.unicis.example.yml` against the **confirmed actual** deployment; it is a template, not permission to run it against production.
5. Under the deployment owner's explicit authorization and appropriate write freeze, apply `prisma migrate deploy` as a controlled one-off migration using the reviewed new API image and the confirmed target configuration. Application startup must use `npm run start`, with no implicit db push/reset. Do not change MySQL image/version/volume as part of this issuer extension.
6. Start reviewed new app images with signing disabled initially. Verify native health/API/account/RSA behavior, provision/backfill intended licenses explicitly, enable issuer signing and perform fresh real HTTPS Unicis interoperability checks. Confirm proxy logs do not capture bodies/keys/tokens and request limits are appropriate.
7. Only after issuer/trust/HTTPS acceptance, coordinate `LICENSEGATE_ALLOW_NETWORK=true` and platform release timing with the Unicis owner. Monitor safely without logging key-bearing bodies or JWS proofs.

Rollback: disable issuer signing/coordinate Unicis outbound disablement, freeze authority administration, and restore the recorded prior application/frontend image/configuration while **retaining the additive table**. Old native API compatibility with the migrated schema was tested locally. Old code does not maintain entitlement revisions: do not permit authority edits or mixed old/new writers and then re-enable signed verification without reconciliation. Existing verified platform proofs remain bounded by the platform's existing grace/expiry rules; no billing/unsigned fallback is introduced.

A destructive table drop is not the standard rollback and was not run. If data/schema restoration is required, use the tested protected backup procedure with the deployment owner; the two original migrations/schema/data must remain intact and dedicated key/trust history must be retained. Before returning to the new issuer, reconcile any native changes and ensure revisions cannot decrease relative to previously accepted platform proofs; rerun interoperability before enablement.

The disposable local Compose project is removed after validation (`docker compose -p licensegate-unicis-test -f docker-compose.test.yml down -v --remove-orphans`); tmpfs test data is discarded. Local built images are retained for review. This cleanup targets only that explicitly named test project.
