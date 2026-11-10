# LicenseGate: shared contract v1

Updated: 2026-11-10.

**Status: platform policy, signature verification, and additive persistence are implemented in iterations 2–3; no production cutover or issuer API deployment has occurred.** The migration has been tested only against a disposable database. Online transport/scheduling remain iteration 4; LicenseGate's signed API is iteration 6. The customer has not yet supplied its private repository. Current stock endpoints cannot implement this contract. The shared offline proof verifier exists, but issuance, real file import, and clock enforcement remain iterations 12–13. This contract follows the [agreements](licensegate-questions-and-answers.en.md), [code inventory](licensegate-access-inventory.en.md), and [implementation plan](licensegate-implementation-plan.en.md).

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

**Not implementable with current stock LicenseGate. Issuance requires its private repository and iteration 12; real platform import is iteration 13.**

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

These are future Pages API routes; none exists yet. Use the established `{ data, error }` envelope for these new endpoints, with stable machine error codes and safe messages. Existing `/api/check-plan` and `/api/has-plan` consumers retain their compatibility contract until migrated together.

| Route                                    | Action / body                                                                                                  | Authorization                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `GET /api/teams/[slug]/license`          | Safe status, source, licensed/effective tier, license expiry, grant/file expiry, last check, masked key suffix | Actual authenticated session; team membership role ADMIN |
| `POST /api/teams/[slug]/license`         | Activate/replace online credential: `{ licenseKey }`                                                           | Same ADMIN; online source/network permitted              |
| `POST /api/teams/[slug]/license/recheck` | Refresh the stored online credential; no caller-provided tier/team                                             | Same ADMIN                                               |
| `POST /api/teams/[slug]/license/offline` | Import `{ schemaVersion: 1, token }` from a selected file                                                      | Same ADMIN; self-hosted only; after issuer changes       |

Require the real session membership role `ADMIN`, not the synthetic administrator returned by bearer-key authentication. Existing OWNER/MEMBER/AUDITOR roles and billing privileges do not implicitly grant the new management permission. License management remains available without a paid license. Check authentication and membership before exposing any license state; rate-limit mutations and audit attempts without logging keys/files. Validate same-origin/session mutation protections as part of implementation.

Ordinary members obtain sanitized access state through existing plan/team responses, not raw proofs. Use 401 for no authentication, 403 for insufficient role/team permission, 400 for malformed input, 413 for oversized artifacts, 422 with `LICENSE_INVALID` for a verified invalid candidate/file, and 503 with `LICENSE_VERIFICATION_UNAVAILABLE` when verification cannot be trusted or reached. No mutation commits on either failure. Guarded paid operations use 403 with `LICENSE_REQUIRED`; existing auth/resource failures still take precedence.

## 7. Persistence and configuration

Platform storage is implemented by iteration 3's additive migration; the LicenseGate extension remains proposed. No migration has been applied to the application database.

The platform has one paid-access authority: verified licenses. As agreed on 2026-11-10, all teams switch together before release; there is no authority-selector column, enum, or subscription fallback in the new resolver. Existing API/UI consumers are integrated in their planned iterations before that release.

`TeamLicense` has eight persisted fields:

| Field                     | Purpose                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `teamId`                  | Primary key and cascading foreign key to Team; one license record per team            |
| `source`                  | ONLINE or OFFLINE; selects refresh versus local verification                          |
| `keyCiphertext`           | Encrypted raw key for future online refresh; null for offline                         |
| `verifiedToken`           | Encrypted signed JWS proof, saved only after successful verification                  |
| `verifiedAt`              | Historical successful acceptance time; anchors online freshness/grace                 |
| `lastAuthoritativeStatus` | Last trusted license status; later outages cannot erase a rejection                   |
| `refreshUnavailable`      | Boolean transport/untrusted-response failure flag, separate from authoritative status |
| `version`                 | Single positive local update version for concurrent-write checks                      |

License ID/revision, proof ID, tier, and both expiry dates come from the reverified proof. The masked suffix is computed from the decrypted online key only for the safe status projection. There is no separate row ID, copied claims, diagnostic attempt timestamps, or creation/update timestamps. `license.expiresAt` in the signed data is the issuer's paid-license expiry; `exp` is the effective grant deadline, which may be earlier offline. Both can be displayed without duplicate database columns.

`Subscription` and `Payment` keep the existing billing request, selected plan, interval, and payment history. Their fields do not authorize paid access after the cutover. LicenseGate's proposed `UnicisEntitlement` remains a separate issuer-side extension with immutable team/hosting binding, tier, and revision; native owner/activity/expiry changes must consistently advance that revision.

Store a proof only after successful verification. An authoritative rejection disables the prior grant; a later network error must not resurrect it. Verify persisted proof/binding/expiry on load without advancing `verifiedAt`. Keep the last licensed tier for display distinct from effective Community access after loss. Untrusted proof data produces no tier/expiry in the safe status projection.

`keyCiphertext` and `verifiedToken` both hold encrypted envelopes, never plaintext credentials or a bare JWS. AES-256-GCM uses a fresh 12-byte IV and 16-byte tag with envelope `{version:1,alg:"A256GCM",kid,iv,ciphertext,tag}`; byte fields are canonical unpadded base64url. Associated data binds protocol version, team, key ID, and distinct `license-key` / `license-proof` purposes. Offline rows have no raw license key. The shared Prisma client omits both fields by default, including nested queries; internal store queries explicitly select them. Return the store's safe projection to management clients. Do not bypass omission with an explicit secret-field selection in a response handler.

Encryption configuration is lazy and server-only. `LICENSE_ENCRYPTION_KEY` is canonical base64 encoding of 32 random bytes; `LICENSE_ENCRYPTION_KEY_ID` is its non-secret version. Optional `LICENSE_ENCRYPTION_PREVIOUS_KEYS` is a JSON object mapping earlier key IDs to their base64 keys. For rotation, provision the new active key plus retained old decrypt keys consistently to app/worker processes, then re-encrypt existing key/proof envelopes before removing old keys. Read/decrypt and re-encrypt explicitly through the cipher; no automatic rotation job is installed. Keep the matching keys with protected database backups. Signing rotation instead overlaps trusted Ed25519 public keys in `LICENSEGATE_PUBLIC_KEYS`; an unknown/removed signing key invalidates its persisted proofs. Private signing keys never enter the platform.

`models/license.ts` saves only verifier-produced grants; serialized copies cannot authorize persistence. Restoration checks signature, schema, binding, and the historical acceptance time without advancing `verifiedAt`. Previous authenticated claims supply the revision/idempotency floor, so a damaged prior proof fails closed during replacement rather than guessing its contents. Same-proof saves do not extend time; an older acceptance/revision cannot replace a newer record. Keep old signing public keys until their persisted proofs have been refreshed/replaced. One local `version` protects updates; request-to-commit coordination and authoritative denial persistence remain iteration 4. Clock storage will be added with its offline observation/rollback enforcement in iteration 13.

| Server configuration                                                   | Meaning                                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `DEPLOYMENT_MODE`                                                      | Explicit `saas` / `selfhosted` for signature binding; not supplied by the browser                               |
| `LICENSEGATE_BASE_URL`                                                 | Configured HTTPS API origin, not dashboard URL or caller-provided URL                                           |
| `LICENSEGATE_USER_ID`                                                  | Issuing account ID, checked against signed `accountId`                                                          |
| `LICENSEGATE_ISSUER`                                                   | Exact expected `iss`                                                                                            |
| `LICENSEGATE_PUBLIC_KEYS`                                              | Trusted map `kid` → Ed25519 public key; no remote token-selected key lookup                                     |
| `LICENSE_ENCRYPTION_KEY` / `LICENSE_ENCRYPTION_KEY_ID`                 | Server-only active encryption secret and version; rotation retains old decrypt keys until re-encrypted          |
| `LICENSE_ENCRYPTION_PREVIOUS_KEYS`                                     | Optional JSON map of previous encryption key IDs to base64 secrets, used only for decryption                    |
| `LICENSEGATE_ALLOW_NETWORK`                                            | Disable all LicenseGate requests on air-gapped deployments. Disabling it does not create an offline entitlement |
| `LICENSE_CHECK_INTERVAL_MIN` / `LICENSE_GRACE_HOURS`                   | Configurable online checks/outage tolerance; exact production values deferred                                   |
| `LICENSE_CLOCK_TOLERANCE_SECONDS` / `LICENSE_MAX_RESPONSE_AGE_SECONDS` | Proposed 60 seconds for protocol validation; cannot extend signed access expiry                                 |
| Issuer `UNICIS_OFFLINE_MAX_DAYS`                                       | Finite operator-configured offline lifetime; select before enabling issuance                                    |

The per-team `source` decides online refresh versus offline verification. SaaS cannot import offline files. No public `NEXT_PUBLIC_*` setting, billing choice, `ASSET_REQUIRED_PLAN`, or integration availability switch can grant rights above a verified license after the release cutover. `FEATURE_TEAM_*` can remain as service-availability disable switches, combined with entitlement restrictions.

### Isolated storage tests

Run normal unit tests with `npm test -- --watchman=false --runInBand`. Database integration tests use Node's native runner for Prisma 7 ESM compatibility: `npm run test:licensing-storage`. They require **both** `DATABASE_URL` and `LICENSEGATE_TEST_DATABASE_URL` set to the same disposable PostgreSQL URL, hostname `127.0.0.1`, and a database name matching `licensegate_test_[a-z0-9_]+`. The database must already contain the current schema and migration CHECK constraints. The suite creates/deletes only its own fixtures and does not provision or migrate a database. It generates all signing/encryption keys in memory and never calls LicenseGate.

For migration validation, initialize a separate temporary PostgreSQL cluster, generate/apply baseline SQL from the pre-iteration-3 schema with `prisma migrate diff --from-empty --to-schema <baseline.prisma> --script`, and seed billing fixtures. Apply the new migration SQL, compare the fixtures before/after, confirm the Team schema is unchanged, then run the integration suite and compare the migrated database against `prisma/schema.prisma`. Use explicit temporary database URLs for every command and stop the cluster afterwards. No normal build is needed: the existing build script runs `prisma migrate deploy` against the configured database.

## 8. State transitions and operation policy

Iteration 2 implements this policy in [lib/licensing/server.ts](../../lib/licensing/server.ts), backed by a pure module for Node-worker reuse. It consumes internal `LicenseState` with the last authoritative status, optional previously verified snapshot, and a separate refresh-unavailable flag. A later transport error cannot replace a revoked/invalid status. Internal `expiresAtMs`, `verifiedAtMs`, and `nowMs` are milliseconds; iteration 3's verifier normalizes the wire timestamps above. The policy itself does not authenticate raw claims. It requires explicit online timing configuration for online paid access. Missing licensing state resolves to Community; billing data cannot grant access.

For previously verified ONLINE access, `graceUntil = min(expiresAt, verifiedAt + configuredGrace)`. Cache staleness should schedule refresh; it does not create extra grace. An unsuccessful attempt never changes `verifiedAt`. An explicit verified rejection bypasses grace. For OFFLINE, access ends at `exp`; online grace is inapplicable. Never-verified or misconfigured licenses resolve to Community/base.

The pure resolver treats an online snapshot as stale at the configured check interval even if a refresh worker has not run; it then uses only the existing grace deadline. A zero grace period disables tolerated outages, while a fresh successful check remains valid until its next check/expiry. Known expiry is always a hard cutoff. Scheduling and network calls remain iteration 4. Authorized existing read/basic export remains available after license loss according to resource permissions. All teams use this policy after the single release cutover.

| State                                                                       | Paid write / execute                      | Existing authorized read/basic export | Quota behavior                                                                                   |
| --------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Verified Premium/Ultimate                                                   | According to tier and resource permission | Retained                              | Existing team plan caps                                                                          |
| ONLINE outage within grace and expiry                                       | Previously verified tier only             | Retained                              | Same bounded tier caps                                                                           |
| Invalid, revoked, expired, unverified, grace exhausted, offline clock error | Denied                                    | Retained; base operations remain      | Community caps for further growth; preserve existing over-cap users/roles/data; allow reductions |

No license state change calls Fleet disconnect, assigns a retention deletion date, deletes user data, or demotes roles. A successful fresh verification can restore the appropriate paid tier after renewal/reactivation. Source switching requires explicit ADMIN activation/import, never automatic outage fallback.

## 9. Required fixtures and checks for implementation

Iteration 3 generates test-only Ed25519 keys and samples for signature, schema, binding, expiry, nonce/freshness, encryption, persistence, and safe serialization checks. Iteration 4 adds refresh lifecycle/concurrency fixtures; iterations 12–13 add real offline issuance/import, clock rollback, and no-outbound-traffic acceptance. Do not store real customer keys or pretend fixtures came from the deployed issuer.

Iteration 6 must prove interoperability against the modified LicenseGate; iteration 12 must produce a real offline file before iteration 13 end-to-end acceptance. Operator-chosen durations and customer migration dates remain release inputs, not blockers to fixture-based iteration 4.
