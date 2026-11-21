# LicenseGate: shared contract v1

Updated: 2026-11-20.

**Status: online management/enforcement and offline import/clock enforcement are implemented locally. Modified issuer online verification and offline export pass interoperability checks; no platform production cutover has occurred. The deployed issuer is reported with signing disabled; final live trust/signing acceptance remains pending.** Migrations have been tested only on disposable databases. Actual SOC source/image/database parity and final HTTPS/trust still need confirmation. Stock endpoints cannot implement this contract. See the [agreements](licensegate-questions-and-answers.en.md), [inventory](licensegate-access-inventory.en.md), [offline issuer report](licensegate-offline-implementation-report.en.md) and [plan](licensegate-implementation-plan.en.md).

Iteration 8's current Asset batch guards existing platform-owned provisioning/credential operations and preserves authorized reads/UI. `GET /api/teams/[slug]/asset-access` returns feature metadata only (`teamId`, effective tier/status, read/settings/write flags, feature eligibility, signed expiry/grace deadline), never a key or proof. Membership/RBAC precede license checks. Asset's Ultimate threshold is fixed by the typed map, not billing or environment flags. The approved 2026-11-19 Fleet integration now mediates covered browser manager requests and guards paid writes/execution, secret order/renew, and Fleet-team creation. Explicit revocation and authorized reads remain available. Independently issued external credentials and remote schedules remain an operational boundary, with live acceptance pending. See the [current inventory delta](licensegate-access-inventory.en.md#asset-management-update--2026-11-13); no wire/signature changes are introduced by this batch.

The 2026-11-19 central-audit batch uses the same local verified tier for new Retraced publication. Historical viewer/export capability issuance is authorized by current session/team/resource read permission independently of the paid tier. `GET /api/teams/[slug]/audit-access` returns safe recording eligibility/deadlines only; it cannot publish an event or expose provider keys. Team deletion captures a single-use internal final-event callback before the existing license-row cascade, without changing signed claims, storage fields, or issuer endpoints. Delivery/provider acceptance limits are in iteration 8.

## 1. Authority and scope

- A paid license belongs to one immutable platform `teamId` and one `hostingType`: `saas` or `selfhosted`. Tier is `PREMIUM` or `ULTIMATE`; neither an unknown tier nor a generic valid response implies Ultimate. Community is the unlicensed platform tier, not an issued token.
- LicenseGate owns the paid tier, activity, and finite license expiry. The platform owns membership counts, RBAC, feature-to-tier mapping, and existing plan quotas. No `seats` or caller-selected `features` field is required in v1.
- `licenseId`, `teamId`, and `hostingType` do not change on renewal. Tier, expiry, and activity can change on the same key. Cross-hosting transfer is prohibited. Hardware, hostnames, installation IDs, and clone detection are absent.
- The new protocol uses typed issuer-side fields. Native `scope` remains available to existing LicenseGate integrations and operator labels; it is not parsed as an entitlement or used as fallback. Logged request `metadata` is never a license record. Existing licenses require explicit operator backfill of typed claims before using this protocol.

## 2. Signature format and trust

Use one compact JWS, `base64url(protectedHeader).base64url(payload).base64url(signature)`, with UTF-8 JSON and ordinary encoded payload. Sign the transmitted segments; do not reserialize the JSON before verifying. This format is defined by [RFC 7515](https://www.rfc-editor.org/rfc/rfc7515.html).

The v1 protected header is:

```json
{
  "alg": "Ed25519",
  "kid": "unicis-entitlements-2026-01",
  "typ": "unicis-license-online+jwt"
}
```

`alg` is exactly `Ed25519`, using the fully specified identifier registered by [RFC 9864](https://www.rfc-editor.org/rfc/rfc9864.html#section-2.2). Offline uses `typ: unicis-license-offline+jwt`. Reject all other algorithms/types, including `none` and polymorphic `EdDSA`. Iteration 3 uses Node's native `crypto.verify(null, transmittedSegments, trustedEd25519Key, signature)` with strict header/claim validation. Prove interoperability with the issuer in iteration 6 before accepting real tokens.

`kid` selects only from an operator-configured map of trusted Ed25519 public keys. Never fetch a URL from a token or trust its `jwk`, `jku`, or certificate fields. Reject unsupported critical/header extensions, unencoded/detached payloads, duplicate JSON keys, malformed base64url, and oversized input. A dedicated private key stays in LicenseGate; do not reuse its generic RSA challenge-signing key. These strict typing and validation rules follow [JWT best practices](https://www.rfc-editor.org/rfc/rfc8725.html#section-3).

Require exact configured issuer, audience, account, purpose, and team/hosting binding. JWS authenticates data; it does not encrypt the payload. Do not put raw license keys, personal information, or admin credentials in claims.

## 3. Common claims

All timestamps are integer UTC Unix seconds from 0 through 253402300799 (year 9999), not milliseconds. IDs/issuer are case-sensitive strings of 1–256 characters; `kid` is 1–100. Account IDs are decimal strings of at most 64 characters. The schema is closed: unexpected fields are rejected, not merged into access decisions.

| Field                 | Rule                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`       | Exactly `1`                                                                                                                  |
| `iss`                 | Exact configured issuer; production value `https://licensegate-api.soc.unicis.tech`                                          |
| `aud`                 | Exactly `unicis-platform`                                                                                                    |
| `accountId`           | Exact configured LicenseGate issuing account, represented as a decimal string; public configuration, not an admin credential |
| `purpose`             | `online-verification` or `offline-license`, matching the expected `typ` and flow                                             |
| `iat`                 | Issuance time; cannot be unreasonably in the future                                                                          |
| `exp`                 | Finite expiry of the signed proof; exclusive upper bound                                                                     |
| `jti`                 | Issuer-generated unique proof ID; not a license key                                                                          |
| `license.id`          | Stable LicenseGate license ID, normalized to string                                                                          |
| `license.revision`    | Integer 1–2147483647; increases on tier/expiry/activity changes, including changes through existing admin APIs               |
| `license.teamId`      | Immutable platform team ID, not a slug or browser-selected tenant                                                            |
| `license.hostingType` | Immutable `saas` or `selfhosted`                                                                                             |
| `license.tier`        | Exactly `PREMIUM` or `ULTIMATE`                                                                                              |
| `license.expiresAt`   | Finite paid-license expiry; distinct from an earlier offline file expiry                                                     |

`license` exists only in a successful online result or an offline file. For a valid online result, `exp === license.expiresAt`. For offline, `iat < exp <= license.expiresAt`; the issuer additionally caps `exp` by configured offline lifetime. A configurable clock tolerance applies to issuance/freshness checks, **not to extending paid access beyond `exp`**. Proposed initial protocol tolerance/max response age: 60 seconds, adjustable in tests/configuration; production check/grace/offline lifetimes remain deferred.

## 4. Online LicenseGate API — new endpoint

`POST /v1/unicis/licenses/verify` on the configured HTTPS API origin. No redirects to other origins. `Content-Type: application/json`; maximum request/response body 32 KiB. Do not put the key in the path, query, logs, or returned body. No admin API key is required in Unicis.

Request:

```json
{
  "schemaVersion": 1,
  "accountId": "5",
  "licenseKey": "TEST_KEY_NOT_A_REAL_LICENSE",
  "teamId": "team-example",
  "hostingType": "saas",
  "nonce": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
}
```

Examples are illustrative, not credentials or signed fixtures. In real requests, `nonce` is 32 cryptographically random bytes encoded as unpadded base64url (43 characters), generated once per attempt. The platform obtains the team from authenticated server context and hosting type from server configuration. The key is an exact case-sensitive string, 1–1024 UTF-8 bytes; do not lowercase it. Reject caller-supplied tier, expiry, or feature grants.

Resolve the native key within the requested issuing account and verify record ownership before constructing positive claims. Signed `accountId` comes from that ownership, not an arbitrary echoed caller field.

HTTP 200 response is exactly `{ "token": "<compact JWS>" }`. The signed positive payload has the common claims plus `nonce`, `request`, and `result`:

```json
{
  "schemaVersion": 1,
  "iss": "https://licensegate-api.soc.unicis.tech",
  "aud": "unicis-platform",
  "accountId": "5",
  "purpose": "online-verification",
  "iat": 1794182400,
  "exp": 1796774400,
  "jti": "response-example-1",
  "nonce": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "request": { "teamId": "team-example", "hostingType": "saas" },
  "result": "VALID",
  "license": {
    "id": "license-example",
    "revision": 1,
    "teamId": "team-example",
    "hostingType": "saas",
    "tier": "PREMIUM",
    "expiresAt": 1796774400
  }
}
```

For authoritative rejection, use the same online header/common claims, echo signed `nonce`/`request`, set `license: null`, and choose one result: `NOT_FOUND`, `NOT_ACTIVE`, `EXPIRED`, `BINDING_MISMATCH`, `UNCONFIGURED`. A rejection's `exp` is a short response deadline (`iat + maxResponseAgeSeconds`), not the expired license's old date. No denial token can grant access. Invalid/missing typed issuer data returns `UNCONFIGURED`; never guess from scope or billing.

Acceptance order:

1. Check size/encoding/header, use the configured trust key, and verify the exact JWS signature before trusting claims.
2. Validate the closed schema, expected issuer/audience/account/type/purpose, and time bounds.
3. For **every** online result, require the exact outstanding nonce, exact signed request team/hosting, `iat` consistent with request start and receipt, and maximum response age. Consume the nonce once. A cached result is never accepted as a fresh check.
4. For `VALID`, compare nested license binding to the same expected context; require finite future expiry, supported tier, and nondecreasing revision for this license.
5. Commit only if the local license-record version still matches the version captured before the request. An older in-flight check must not overwrite a newly activated key or newer result.

| Response condition                                                                                      | Platform classification                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fully verified `VALID`                                                                                  | Store proof and update successful verification time; resolve tier                                                                                              |
| Fully verified rejection for the currently active credential                                            | Drop paid writes/jobs immediately, preserve authorized reads/base access; no outage grace                                                                      |
| Timeout, DNS/TLS failure, 429, 5xx, malformed/unsigned response, invalid signature, unknown key/version | Unavailable/untrusted verification; never grant or refresh rights from it; only an existing verified snapshot may survive within its existing grace and expiry |
| HTTP 400                                                                                                | Request/configuration defect, not cryptographic proof that a license is revoked; surface safely and do not advance verification time                           |
| Failed activation/replacement candidate                                                                 | Keep the previously valid, different credential; candidate never becomes active                                                                                |

TLS certificate validation must remain enabled independently of the Fleet client's global TLS override identified in inventory F09. Retry/timeout logic must not log key-bearing request bodies or authorization headers.

## 5. Offline issuer and artifact — after LicenseGate modifications

**Implemented by the modified issuer in iteration 12 and platform iteration 13. Stock LicenseGate cannot issue this format; local results do not establish deployed signing/HTTPS readiness.**

The [iteration 12 specification](licensegate-offline-issuer-handoff.en.md) expands implementation, operator UI, configuration, acceptance and report requirements without changing the v1 signed schema below. Issuance is covered by the [implementation report](licensegate-offline-implementation-report.en.md); production offline lifetime remains unselected.

Proposed operator endpoint: `POST /admin/unicis/licenses/{licenseId}/offline`, using LicenseGate's existing administrative authentication and license-owner authorization. Optional body `{ "validUntil": <Unix seconds> }` requests a shorter lifetime only; team, hosting type, tier, and activity always come from the stored license. Do not expose this endpoint or admin credentials to a customer's platform.

The issuer requires an active, configured, unexpired paid license bound to `selfhosted`. It sets `exp = min(license.expiresAt, iat + offlineLifetime, requestedValidUntil if supplied)`, rejects `exp <= iat`, and uses the dedicated entitlement key. No permanent file, new service, or customer portal.

UTF-8 `.license.json` file / response:

```json
{ "schemaVersion": 1, "token": "<compact offline JWS>" }
```

Only the JWS grants anything; wrapper fields are not authoritative. Maximum artifact size is 32 KiB. Offline payload uses the common claims and nested license above with `purpose: offline-license`, `hostingType: selfhosted`, a new `jti`, and capped `exp`. It has **no** online `nonce`, `request`, or `result`. The protected `typ` must be `unicis-license-offline+jwt`. The two flows share typed license data and trust keys, but their validation rules cannot be interchanged.

Import verifies the entire artifact before replacing state. Reimport of the same `jti` is idempotent and does not reset expiry/clock history. Reject a lower revision for the same license once a newer revision was accepted. A new file is required after renewal or a tier/expiry change. Server-side revocation cannot reach an already disconnected artifact; its signed `exp` bounds offline access.

Offline mode uses no LicenseGate network calls or outage grace. Local expiry checks run on access, not just cron. Persist the highest trusted local UTC time; reject rollback beyond configured tolerance without erasing the prior proof or resetting its clock history. Base access/read/export remain available. No hardware or clone defense is implied.

## 6. Platform management API and permissions

Iterations 7 and 13 implement these Pages API routes. Responses use `{ data, error }`, with safe status data on success and a stable machine error code/safe message on failure. Existing `/api/check-plan` and `/api/has-plan` consumers retain their compatible success shapes with verified entitlement authority.

| Route                                    | Action / body                                                                                                  | Authorization                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `GET /api/teams/[slug]/license`          | Safe status, source, licensed/effective tier, license expiry, grant/file expiry, last check, masked key suffix | Actual authenticated session; team membership role ADMIN |
| `POST /api/teams/[slug]/license`         | Activate/replace online credential: `{ licenseKey }`                                                           | Same ADMIN; online source/network permitted              |
| `POST /api/teams/[slug]/license/recheck` | Refresh the stored online credential; no caller-provided tier/team                                             | Same ADMIN                                               |
| `POST /api/teams/[slug]/license/offline` | Import `{ schemaVersion: 1, token }` from a selected file                                                      | Same ADMIN; self-hosted only                             |

Require the real session membership role `ADMIN`, not the synthetic administrator returned by bearer-key authentication. Existing OWNER/MEMBER/AUDITOR roles and billing privileges do not implicitly grant the new management permission. License management remains available without a paid license. Check authentication and membership before exposing any license state; rate-limit mutations and audit attempts without logging keys/files. Validate same-origin/session mutation protections as part of implementation.

The implemented status DTO is [TeamLicenseStatus](../../types/license.ts): `teamId`, `hostingType`, `source`, `status`, `effectiveTier`, `licensedTier` (last confirmed paid plan), `expiresAt` (grant deadline), `licenseExpiresAt`, `verifiedAt`, `graceUntil`, `keyLast4`, and `onlineEnabled`. Dates are ISO strings or null. Only the reverified stored proof supplies tier/expiry. Status resolution and display use the same committed row; no status GET calls LicenseGate. Full keys/proofs never enter responses or the browser cache.

Implemented mutations require `Origin` equal to the configured `APP_URL` origin and `X-Unicis-License-Request: 1`; forwarded host headers cannot choose this origin. `Sec-Fetch-Site`, when present, must be `same-origin`. Use uncompressed UTF-8 `application/json`: online routes accept at most 4 KiB, offline import at most 32 KiB. Recheck accepts an empty body or `{}`, activation accepts only `{ licenseKey }`, with a nonblank key up to 1024 UTF-8 bytes, and offline import accepts only `{ schemaVersion: 1, token }`. Reject duplicate or extra fields. Next body parsing is disabled, so authentication precedes parsing and credentials/proofs are not attached to `req.body`. A process-global budget permits five POST attempts per team per minute across all three mutations, returns 429 with `Retry-After`, and does not rate-limit status GETs. Multiple application replicas require a coordinated ingress budget if a fleet-wide cap is needed.

`team.license.activate` / `team.license.recheck` / `team.license.offline` operational JSON logs contain only time, action, authenticated actor/team IDs when known, and a fixed outcome code. They are independent of `sendAudit` and its Ultimate-only customer audit gate; configure ordinary service log collection for retention. Neither request bodies nor exception objects are logged. A failed log sink does not change the operation's committed result.

Framework enforcement (2026-11-20) consumes this same verified state and existing canonical framework lists; it adds no issuer claim, storage column or offline behavior. New selections and framework-specific control changes need the corresponding tier, while authorized historical reads/basic exports and retained selections survive license loss. The existing selection cap uses effective tier; full quota transactions remain iteration 9. See the framework batch in the implementation plan.

Iteration 9 (2026-11-20) reads this same verified state through the quota mutation's transaction client, alongside actual per-team membership/reservation counts and the write. User/admin increases and framework selection are checked at mutation time with bounded Serializable retries, including PostgreSQL adapter commit conflicts. ADMIN/OWNER share the admin quota; unexpired invitations reserve capacity and acceptance rechecks the actual cap. No-op/reduction/base access is preserved after downgrade. Quota rejection is 403 (`TEAM_QUOTA_EXCEEDED`, quota, limit); exhausted conflicts are 409. No signed fields, prepaid-seat claim or schema change is added. Global identity/directory side effects remain outside the platform membership transaction; see iteration 9's acceptance boundary.

Iteration 10 adds the ordinary-member [TeamEntitlementView](../../types/entitlement.ts): exactly `teamId`, effective `tier`, `status`, ISO/null `expiresAt` and `graceUntil`. `GET /api/teams/[slug]/entitlement` requires an actual session and current `team.read` membership. The scoped team list attaches the same view as `entitlement`; shared SSR and legacy plan responses resolve the same locally verified state without issuer I/O. This is display metadata, not a grant or management permission. Keys/proofs, issuer/account details, last licensed tier and management-only fields are excluded. UI consumers match team/deadlines, refresh after activation/recheck and poll/focus-refresh for renewal. `Subscription`/`Payment` remain commercial data only. No signed claim, persistence column or protocol change is introduced.

Use 401 for no authentication, 403 for insufficient role/team permission, 400 for malformed input, 413 for oversized artifacts, 422 with `LICENSE_INVALID` for a verified invalid candidate/file, and 503 with `LICENSE_VERIFICATION_UNAVAILABLE` when verification cannot be trusted or reached. A rejected/untrusted replacement candidate never replaces the saved credential/proof. Recheck is different: a signed denial persists terminal state before returning 422; an unavailable check persists the outage flag without extending successful verification time or erasing a terminal state. The UI reloads committed status after failures. Disabled online access or missing configuration returns a safe 503; unavailable recheck targets and concurrent/superseded operations return 409. All responses are private/no-store. Guarded paid operations in later iterations use 403 with `LICENSE_REQUIRED`; existing auth/resource failures still take precedence.

## 7. Persistence and configuration

Platform storage is implemented by iteration 3's additive migration and iteration 13's offline clock migration. The LicenseGate extensions are implemented in the separate repository; see the online and offline implementation reports. No migration has been applied to the application database.

The platform has one paid-access authority: verified licenses. As agreed on 2026-11-10, all teams switch together before release; there is no authority-selector column, enum, or subscription fallback in the new resolver. Existing API/UI consumers are integrated in their planned iterations before that release.

`TeamLicense` has nine persisted fields (iteration 13 adds the required offline clock to the eight-field baseline):

| Field                     | Purpose                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `teamId`                  | Primary key and cascading foreign key to Team; one license record per team                          |
| `source`                  | ONLINE or OFFLINE; selects refresh versus local verification                                        |
| `keyCiphertext`           | Encrypted raw key for future online refresh; null for offline                                       |
| `verifiedToken`           | Encrypted signed JWS proof, saved only after successful verification                                |
| `verifiedAt`              | Historical successful acceptance time; anchors online freshness/grace                               |
| `clockHighWaterAt`        | Highest local offline UTC observation; retained through proof/source replacement, null until needed |
| `lastAuthoritativeStatus` | Last trusted license status; later outages cannot erase a rejection                                 |
| `refreshUnavailable`      | Boolean transport/untrusted-response failure flag, separate from authoritative status               |
| `version`                 | Single positive local update version for concurrent-write checks                                    |

License ID/revision, proof ID, tier, and both expiry dates come from the reverified proof. The masked suffix is computed from the decrypted online key only for the safe status projection. There is no separate row ID, copied claims, diagnostic attempt timestamps, or creation/update timestamps. `license.expiresAt` in the signed data is the issuer's paid-license expiry; `exp` is the effective grant deadline, which may be earlier offline. Both can be displayed without duplicate database columns.

`Subscription` and `Payment` keep the existing billing request, selected plan, interval, and payment history. Their fields do not authorize paid access after the cutover. LicenseGate's proposed `UnicisEntitlement` remains a separate issuer-side extension with immutable team/hosting binding, tier, and revision; native owner/activity/expiry changes must consistently advance that revision.

Store a proof only after successful verification. An authoritative rejection disables the prior grant; a later network error must not resurrect it. Verify persisted proof/binding/expiry on load without advancing `verifiedAt`. Keep the last licensed tier for display distinct from effective Community access after loss. Untrusted proof data produces no tier/expiry in the safe status projection.

`keyCiphertext` and `verifiedToken` both hold encrypted envelopes, never plaintext credentials or a bare JWS. AES-256-GCM uses a fresh 12-byte IV and 16-byte tag with envelope `{version:1,alg:"A256GCM",kid,iv,ciphertext,tag}`; byte fields are canonical unpadded base64url. Associated data binds protocol version, team, key ID, and distinct `license-key` / `license-proof` purposes. Offline rows have no raw license key. The shared Prisma client omits both fields by default, including nested queries; internal store queries explicitly select them. Return the store's safe projection to management clients. Do not bypass omission with an explicit secret-field selection in a response handler.

Encryption configuration is lazy and server-only. `LICENSE_ENCRYPTION_KEY` is canonical base64 encoding of 32 random bytes; `LICENSE_ENCRYPTION_KEY_ID` is its non-secret version. Optional `LICENSE_ENCRYPTION_PREVIOUS_KEYS` is a JSON object mapping earlier key IDs to their base64 keys. For rotation, provision the new active key plus retained old decrypt keys consistently to app/worker processes, then re-encrypt existing key/proof envelopes before removing old keys. Read/decrypt and re-encrypt explicitly through the cipher; no automatic rotation job is installed. Keep the matching keys with protected database backups. Signing rotation instead overlaps trusted Ed25519 public keys in `LICENSEGATE_PUBLIC_KEYS`; an unknown/removed signing key invalidates its persisted proofs. Private signing keys never enter the platform.

`models/license.ts` saves only verifier-produced grants; serialized copies cannot authorize persistence. Restoration checks signature, schema, binding, and the historical acceptance time without advancing `verifiedAt`. Previous authenticated claims supply the revision/idempotency floor, so a damaged prior proof fails closed during replacement rather than guessing its contents. Same-proof saves do not extend time; an older acceptance/revision cannot replace a newer record. Keep old signing public keys until their persisted proofs have been refreshed/replaced. One local `version` protects updates. Iteration 4 captures it before activation I/O and checks it on commit; refresh checks use the version read before their request. Verified denials carry an internal capability binding the checked team, hosting type, and credential; plain/serialized objects cannot revoke stored rights. Outages set only the separate flag and never advance `verifiedAt` or erase a terminal status. Clock storage and observation are implemented in iteration 13 as described below.

| Server configuration                                                   | Meaning                                                                                                                                                    |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEPLOYMENT_MODE`                                                      | Explicit `saas` / `selfhosted` for signature binding; not supplied by the browser                                                                          |
| `LICENSEGATE_BASE_URL`                                                 | Configured HTTPS online API origin; not required when outbound checks are disabled                                                                         |
| `LICENSEGATE_USER_ID`                                                  | Issuing account ID, checked against signed `accountId`                                                                                                     |
| `LICENSEGATE_ISSUER`                                                   | Exact expected `iss`                                                                                                                                       |
| `LICENSEGATE_PUBLIC_KEYS`                                              | Trusted map `kid` → Ed25519 public key; no remote token-selected key lookup                                                                                |
| `LICENSE_ENCRYPTION_KEY` / `LICENSE_ENCRYPTION_KEY_ID`                 | Server-only active encryption secret and version; rotation retains old decrypt keys until re-encrypted                                                     |
| `LICENSE_ENCRYPTION_PREVIOUS_KEYS`                                     | Optional JSON map of previous encryption key IDs to base64 secrets, used only for decryption                                                               |
| `LICENSE_HTTP_TIMEOUT_MS` / `LICENSE_HTTP_MAX_ATTEMPTS`                | Total per-attempt deadline (default 5000 ms, at most 10000) and attempts (default 2, at most 3); transient retry backoff 100/200 ms                        |
| `LICENSEGATE_ALLOW_NETWORK`                                            | Default false; true explicitly enables online jobs/requests. False disables outbound use without granting access or restoring billing-based access         |
| `LICENSE_CHECK_INTERVAL_MIN` / `LICENSE_GRACE_HOURS`                   | Explicit required timing when online checks are enabled; `.env.example` values 60/72 are provisional, exact production values deferred                     |
| `LICENSE_CLOCK_TOLERANCE_SECONDS` / `LICENSE_MAX_RESPONSE_AGE_SECONDS` | Default 60 seconds (release setting); clock tolerance also bounds offline rollback, and never extends signed expiry                                        |
| Issuer `UNICIS_OFFLINE_ENABLED` / `UNICIS_OFFLINE_LIFETIME_SECONDS`    | Independent issuance switch and explicit finite lifetime in seconds, no default; select before enablement. Proposed `UNICIS_OFFLINE_MAX_DAYS` is not read. |

The per-team `source` decides online refresh versus offline verification. SaaS cannot import offline files. No public `NEXT_PUBLIC_*` setting, billing choice, `ASSET_REQUIRED_PLAN`, or integration availability switch can grant rights above a verified license after the release cutover. `FEATURE_TEAM_*` can remain as service-availability disable switches, combined with entitlement restrictions.

### Isolated storage tests

Run normal unit tests with `npm test -- --watchman=false --runInBand`. Native integration tests use Node's runner for Prisma 7 ESM compatibility: `npm run test:licensing-storage` runs storage only; `npm run test:licensing-integration` adds online lifecycle, queue, and local HTTPS tests. They require **both** `DATABASE_URL` and `LICENSEGATE_TEST_DATABASE_URL` set to the same disposable PostgreSQL URL, hostname `127.0.0.1`, and a database name matching `licensegate_test_[a-z0-9_]+`. The database must already contain the current schema and migration CHECK constraints. The suite creates/deletes its own fixtures and does not apply platform migrations. The refresh suite migrates the Graphile job schema only inside this disposable database. It generates entitlement-signing/encryption keys in memory and never calls LicenseGate. Local HTTPS tests bind an ephemeral loopback port using the committed public test-only TLS identity; that identity is unrelated to license signing and must never be used in a deployment.

`node --import tsx --test tests/integration/license-ui.ts` uses the same disposable-database guards for iteration 10. It starts a loopback HTTP adapter around the actual handlers, authenticates real NextAuth session tokens and checks signed/encrypted state, billing separation and team isolation. Its email transport returns an in-memory test response; unexpected outbound requests fail. It neither starts a browser nor proves deployed issuer/HTTPS acceptance.

`npm run test:licensing-mcp` uses the same guarded disposable database for iteration 11, exercising the actual MCP SDK protocol over in-memory transport, loopback platform handlers, hashed Bearer credentials and signed state. It also invokes the current base/retention worker callbacks over real database fixtures. Outbound fetch is restricted to the loopback test origin; no real notification/issuer/Fleet provider is used. First install the standalone package dependencies with `npm ci --prefix src/mcp-server` if absent. The full licensing integration command includes this suite and runs files sequentially because worker callbacks inspect due records across teams. The platform type check excludes the standalone MCP package; also run `npm run build --prefix src/mcp-server` and `npm run check-types --prefix src/mcp-server` (the latter includes integration-test types).

For migration validation, initialize a separate temporary PostgreSQL cluster, generate/apply baseline SQL from the pre-iteration-3 schema with `prisma migrate diff --from-empty --to-schema <baseline.prisma> --script`, and seed billing fixtures. Apply the new migration SQL, compare the fixtures before/after, confirm the Team schema is unchanged, then run the integration suite and compare the migrated database against `prisma/schema.prisma`. Use explicit temporary database URLs for every command and stop the cluster afterwards. No normal build is needed: the existing build script runs `prisma migrate deploy` against the configured database.

### Optional actual-issuer integration

[license-issuer.ts](../../tests/integration/license-issuer.ts) additionally runs fresh requests against the supplied modified LicenseGate checkout. Set `LICENSEGATE_SOURCE_PATH` to its absolute path and `LICENSEGATE_TEST_MYSQL_URL` to an already migrated disposable `mysql://…@127.0.0.1:<port>/licensegate_test_<suffix>` database. The existing matching disposable PostgreSQL variables above remain mandatory. Install the issuer backend's locked dependencies and generate its Prisma client beforehand. Without `LICENSEGATE_SOURCE_PATH`, only this optional cross-repository test is skipped; the independent platform integration suites still run.

The [test child](../../tests/helpers/license-issuer.cjs) reads that checkout, creates only synthetic issuer owner `700007` (refusing a preexisting owner), generates a temporary signing key, starts the actual Express API on loopback, and removes its fixtures/key at shutdown. The parent uses the actual platform verifier, encrypted persistence, management handlers, and refresh task through a loopback HTTPS bridge with an explicit test-only trusted CA. A fixture supplies the session identity; real database memberships supply current authorization. Production route wiring to `getSession` is covered by Jest. These tests do not authenticate to the deployed SOC dashboard or prove browser/NextAuth/production proxy acceptance, and must never target customer databases. No file in the issuer checkout is modified.

## 8. State transitions and operation policy

Iteration 2 implements this policy in [lib/licensing/server.ts](../../lib/licensing/server.ts), backed by a pure module for Node-worker reuse. It consumes internal `LicenseState` with the last authoritative status, optional previously verified snapshot, and a separate refresh-unavailable flag. A later transport error cannot replace a revoked/invalid status. Internal `expiresAtMs`, `verifiedAtMs`, and `nowMs` are milliseconds; iteration 3's verifier normalizes the wire timestamps above. The policy itself does not authenticate raw claims. It requires explicit online timing configuration for online paid access. Missing licensing state resolves to Community; billing data cannot grant access.

For previously verified ONLINE access, `graceUntil = min(expiresAt, verifiedAt + configuredGrace)`. Cache staleness should schedule refresh; it does not create extra grace. An unsuccessful attempt never changes `verifiedAt`. An explicit verified rejection bypasses grace. For OFFLINE, access ends at `exp`; online grace is inapplicable. Never-verified or misconfigured licenses resolve to Community/base.

The pure resolver treats an online snapshot as stale at the configured check interval even if a refresh worker has not run; it then uses only the existing grace deadline. A zero grace period disables tolerated outages, while a fresh successful check remains valid until its next check/expiry. Known expiry is always a hard cutoff. Scheduling and bounded network calls are provided by iteration 4; local entitlement reads do not perform them. Authorized existing read/basic export remains available after license loss according to resource permissions. All teams use this policy after the single release cutover.

| State                                                                       | Paid write / execute                      | Existing authorized read/basic export | Quota behavior                                                                                   |
| --------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Verified Premium/Ultimate                                                   | According to tier and resource permission | Retained                              | Existing team plan caps                                                                          |
| ONLINE outage within grace and expiry                                       | Previously verified tier only             | Retained                              | Same bounded tier caps                                                                           |
| Invalid, revoked, expired, unverified, grace exhausted, offline clock error | Denied                                    | Retained; base operations remain      | Community caps for further growth; preserve existing over-cap users/roles/data; allow reductions |

No license state change calls Fleet disconnect, assigns a retention deletion date, deletes user data, or demotes roles. A successful fresh verification can restore the appropriate paid tier after renewal/reactivation. Source switching requires explicit ADMIN activation/import, never automatic outage fallback.

### Online runtime and scheduling (iteration 4)

[Runtime](../../lib/licensing/runtime.ts) reads the persisted proof/status for every entitlement decision, so a separate app process sees committed changes without an invalidation message. The singleton caches only configuration, verifier/cipher, and clients. Internal `activate` and `refresh(force=true)` are server primitives; session ADMIN checks, rate limiting, management routes, and UI remain iteration 7.

[Worker scheduling](../../workers/tasks/license-refresh.ts) scans online records in pages of 100 at startup and through a one-minute dispatcher cron. It enqueues only team IDs, with a per-team queue and job key. The dispatcher uses `preserve_run_at`; the completed refresh replaces its next job with a configured interval delay, including after outages and denials. This makes cooldown durable without attempt-timestamp fields. Offline/deleted records do not schedule further work. Graphile's [job-key scheduling](https://worker.graphile.org/docs/library/add-job) provides queue persistence/deduplication; app logic still checks source and due time.

A PostgreSQL transaction advisory lock serializes refresh attempts across processes. During bounded HTTPS I/O the transaction holds one connection but no license-row lock. Its timeout is attempts × per-attempt deadline + 5300 ms (including DB margin/backoff); the regular worker concurrency bounds connection use. Activation remains free to commit concurrently, and the original version check prevents any older positive/negative/outage result from overwriting it. Do not add a row lock around HTTP or restore the removed second counter.

The [transport](../../lib/licensing/transport.ts) uses Node [HTTPS](https://nodejs.org/api/https.html#httpsrequestoptions-callback) with explicit certificate and hostname verification, an independent connection, no redirects, and a bounded uncompressed JSON body. It does not inherit the global Fleet Agent/TLS override. HTTP failures and untrusted data are unavailable verification, not proof of revocation. New nonces are generated for retry attempts; no raw response, request body, key, or cause is logged.

`LICENSEGATE_ALLOW_NETWORK` is false unless explicitly set to true. With false, worker tasks return before licensing initialization and internal activation/refresh return disabled. This is an outbound-permission setting, not a transitional access authority. Keep it false until the signed issuer API is deployed/configured; existing stock verification is not a fallback.

### Offline import and local time (iteration 13)

`POST /api/teams/[slug]/license/offline` is implemented with the same actual-session ADMIN and origin/header checks as activation. It accepts the original closed artifact `{schemaVersion:1,token}` in at most 32768 raw UTF-8 bytes (online activation/recheck remain 4 KiB). Authentication precedes body consumption; no parser attaches the proof to `req.body`. `LICENSE_OFFLINE_UNSUPPORTED` is 403 on SaaS, `LICENSE_CLOCK_ERROR` is 409 on rollback, and invalid/mismatched/expired files return 422 `LICENSE_INVALID`. Candidate failure preserves existing credentials/proof. All three management mutations share five attempts per team/minute/process and safe operational logging.

Runtime import verifies with the configured public trust and the server's current time, observes the durable clock, then verifies again against effective time before the version-guarded save. Previous reverified claims retain the revision floor. Same `jti` does not advance `verifiedAt`, change version/proof or restore a terminal rejection. A known REVOKED/INVALID/EXPIRED record requires a higher revision for an offline replacement of the same license. No online call is made and no online URL/timing is needed with networking disabled; issuer/account/public keys/encryption/hosting configuration is still required.

Offline resolution advances `clockHighWaterAt` with an atomic `GREATEST` update, preserving at least acceptance time. A lazy independent PostgreSQL connection (max one per process) commits observations outside business transactions, so their rollback cannot erase an observed floor and cannot exhaust nested Prisma-pool acquisition. Clock I/O failure fails closed. Observations do not change the proof/version. They survive new files and explicit ONLINE/OFFLINE changes. Within configured clock tolerance, effective time is `max(current time, recorded time)`; beyond it paid access is denied with `clock-error`. Correcting time can restore an otherwise valid proof. No online grace extends file expiry. Keep the clock record and encryption keys with backups; DB snapshot rollback/machine tamper defense and a manual clock-reset operation are outside scope.

Both Prisma and clock connections explicitly select UTC because the installed adapter assumes UTC while decoding timestamptz. Non-UTC server-default integration tests cover this. Review legacy timestamp interpretation if a deployment previously used non-UTC adapter sessions; this change performs no timestamp rewrite or application migration.

Run `node --import tsx --test tests/integration/license-offline.ts` with the same guarded disposable PostgreSQL URLs. Optional `LICENSEGATE_OFFLINE_FIXTURE_FILE=/absolute/path/offline-responses.json` loads the issuer's synthetic public artifact/context bundle; absent this file, generated-protocol tests run and the transferred-issuer-artifact case is skipped. The local accepted run includes all six actual exports at their captured verification times. Real NextAuth session/HTTP import and database/clock behavior are tested; global outbound fetch is blocked. Component tests cover file selection/bytes/size/feedback; this does not claim production browser/proxy or disconnected deployment acceptance.

## 9. Required fixtures and checks for implementation

Iteration 3 generates test-only Ed25519 keys and samples for signature, schema, binding, expiry, nonce/freshness, encryption, persistence, and safe serialization checks. Iteration 4 tests renewal, tier changes, all signed denials, outage/grace/expiry, restart/cross-process reads, replay, failed replacement, concurrent activation/refresh, durable cooldown, and actual TLS validation; iterations 12–13 add real offline issuance/import, clock rollback, and no-outbound-traffic acceptance. Do not store real customer keys or pretend fixtures came from the deployed issuer.

Iteration 6 must prove interoperability against the modified LicenseGate; iteration 12 must produce a real offline file before iteration 13 end-to-end acceptance. Operator-chosen durations and customer migration dates remain release inputs to finalize before enabling online checks and the release cutover.
