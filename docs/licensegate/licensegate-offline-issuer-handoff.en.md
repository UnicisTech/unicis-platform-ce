# LicenseGate: offline issuance specification — iteration 12

Prepared: 2026-11-20. Target: the separate LicenseGate repository.

> Historical iteration 12 specification. The [current v1 contract](licensegate-contract-v1.en.md) supersedes the example signed claims and defines the current offline file.

Give the implementing agent this file and [shared contract v1](licensegate-contract-v1.en.md). Read its sections 1–3 and 5 as the protocol reference. The [online handoff](licensegate-issuer-handoff.en.md) and [issuer report](licensegate-implementation-report.en.md) describe the earlier iteration, not instructions to repeat it. The original customer draft is historical context, not the implementation authority.

## Objective and agreed boundaries

Let a LicenseGate operator download a signed offline license file for an existing self-hosted team's paid license. The customer manually imports it into Unicis in iteration 13. Implement issuer service, authenticated export, administration UI, tests and operator documentation; return a report document.

No additional business decision blocks this implementation:

- One license covers one team; only `PREMIUM` and `ULTIMATE` are issued. Community requires no key/file.
- Use the existing LicenseGate service and dedicated entitlement signer. The same authoritative license data serves online verification and offline issuance.
- Bind the file to the stored team ID and `selfhosted` hosting type. No SaaS export, hardware binding, instance-wide license or clone detection.
- Offline renewal/tier changes require a newly issued file and manual import. Online renewal continues automatically on the existing key.
- Features, quotas, membership counts, Wise payments and commercial renewal/proration rules remain outside the issuer. Do not add seat/feature claims.
- **Production offline lifetime is deferred, not approved here.** Implement an explicit configurable cap and use short values in tests. Missing/invalid configuration must refuse issuance. A production value must be selected before enablement; no permanent token or silently chosen production default.

This is the separately requested offline iteration. Earlier wording that offline work is deferred refers to the completed online scope. Production deployment, live signing enablement/key rotation and Unicis import/clock enforcement are separate actions.

## Source baseline to inspect

The platform agent inspected `/Users/yaroslavbondarets/Prog/Freelance/Predrag/LicenseGate/licensegate` read-only at HEAD `2087e81e1b1196fe45e5889d4af2a4d448368213`. The checkout had existing documentation/instruction changes; preserve them. Recheck actual HEAD, local changes and repository instructions before editing. This identifies local source, not the deployed image.

| Current location in LicenseGate                                          | Relevance                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/unicis/signer.ts`                                           | Shared key loading currently requires `UNICIS_ONLINE_ENABLED=true`; the protected header is hardcoded to the online type. It cannot issue compatible offline proofs unchanged. |
| `backend/src/unicis/schema.ts`, `verify.ts`                              | Typed stored entitlement, finite whole-second expiry, native restriction checks and authoritative online claims. Reuse these invariants.                                       |
| `backend/src/controller/license.controller.ts`                           | Owner-scoped administration and transaction/row-lock conventions used for authority mutations.                                                                                 |
| `backend/src/routers/public/license.controller.ts`, `routers/license.ts` | Native authenticated REST and protected tRPC administration; the Svelte editor uses tRPC.                                                                                      |
| `backend/src/app.ts`, `unicis/http.ts`                                   | Authentication boundary, JSON limits and error handling. Only the existing exact online verification route bypasses native auth.                                               |
| `frontend/src/routes/(app)/licenses/[id]/edit/+page.svelte`              | Existing operator license screen; add the export action here or its existing component.                                                                                        |
| `backend/tests/unicis.test.cjs`, `interop.cjs`                           | Disposable MySQL/HTTP/signing tests and read-only execution of the actual Unicis verifier.                                                                                     |

Preserve native APIs/accounts/licenses, RSA keys, upstream notices and the signed online contract. No unrelated upgrade or new signing service. Issuance should not require a new license table or schema migration.

The local Unicis verifier checkout is `/Users/yaroslavbondarets/Prog/Freelance/Predrag/Website/website-new/unicis-platform`; use it read-only for interoperability. Reconfirm availability rather than substituting a copied issuer-side verifier.

## 1. Shared signer and configuration

Reuse the existing `UNICIS_ISSUER`, `UNICIS_ACCOUNT_ID`, `UNICIS_SIGNING_KEY_ID` and `UNICIS_SIGNING_PRIVATE_KEY_FILE`. Load the same dedicated Ed25519 PKCS#8 key; the public trust map remains `kid` → SPKI PEM. Never reuse native RSA or expose private material in an API/file/build argument/report.

Technical configuration for this iteration:

- Add `UNICIS_OFFLINE_ENABLED`, enabled only by exact `true`, default disabled.
- Add `UNICIS_OFFLINE_LIFETIME_SECONDS`, an explicitly supplied positive whole-second integer within the contract's safe timestamp range. Reject nonfinite, fractional, zero, negative, malformed or unsafe values.
- Keep `UNICIS_ONLINE_ENABLED` and online response-age behavior compatible. Separate shared signing material from mode-specific enablement, so online/offline enable switches are independent. Disabling offline export must not disable online verification; a deployment with both disabled must retain normal native behavior without requiring signing secrets.
- Use fixed server-selected signing methods/purposes for online and offline. Never accept a caller-selected header, algorithm, key, issuer or claims object. Offline signing uses `typ: unicis-license-offline+jwt`; online remains `unicis-license-online+jwt`, both with exact `alg: Ed25519` and configured `kid`.

Add disabled examples and document units, required secrets, public-key distribution and restart behavior. Keep old public trust keys available for outstanding offline files during rotation. Do not enable or rotate signing in the live deployment as part of implementation.

## 2. Owner-authorized issuance service

Create one service used by the REST and dashboard/tRPC actions. Receive the authenticated operator identity, a native license ID and optional requested expiry; never receive authoritative team/tier/hosting data from the caller.

1. Authorize ownership using the existing LicenseGate operator/account flow. This is **not** the Unicis team's ADMIN role. A customer license key alone cannot authorize export. Require any existing administrative mutation permission on scoped native API keys.
2. Read the current native license and typed `UnicisEntitlement` together. The stored native owner must also match the configured issuing account. Reject missing/foreign licenses without revealing their data.
3. Require active status, valid typed team binding, `selfhosted`, `PREMIUM`/`ULTIMATE`, positive supported revision and finite future whole-second native expiry. Reject unsupported native scope/IP/validation-point restrictions consistently with the online extension; never bypass or infer entitlements from them.
4. Use a consistent transaction/snapshot and the existing authority-mutation locking convention. A revocation committed before export's authoritative read must prevent issuance. An export ordered before a subsequent revocation is an already-issued file; it cannot be remotely withdrawn while disconnected.
5. Set `iat` to current integer UTC seconds and calculate:

   ```text
   exp = min(native license expiry, iat + configured offline lifetime,
             requested validUntil when supplied)
   ```

   Validate bounds and reject `exp <= iat`. The request can only shorten the effective lifetime. Preserve the full native expiry as `license.expiresAt`; do not replace it with the earlier file expiry.

6. Generate a fresh `jti`, sign the closed offline payload and return the artifact below. Repeated exports produce new proof IDs but do **not** renew the native license, change its key/binding/tier, increment entitlement revision or consume native validation points. Existing administration mutations still advance revision as before.
7. Record success/failure through existing safe operational logging. Whitelist actor/license ID and outcome; successful issuance may include revision, `kid` and file expiry. Do not log response bodies, tokens, raw license/API keys or signing material, and do not persist the artifact in license notes/metadata or introduce an issuance-history product.

## 3. API and file contract

Implement the contract's operator endpoint: `POST /admin/unicis/licenses/{licenseId}/offline`. Reuse native administrative authentication/owner checks; this endpoint must not inherit the public verification-route exemption. The dashboard may use an equivalent protected tRPC mutation calling the same service. Do not put operator credentials into the customer's Unicis deployment.

Preserve authentication before authoritative lookup/signing. Add a bounded raw-body boundary for this REST route where needed to detect duplicate JSON fields before generic JSON parsing; do not widen the anonymous-route exemption to make parsing easier.

Request: UTF-8 uncompressed JSON, closed schema `{ "validUntil"?: <integer UTC Unix seconds> }`. Accept `{}` for the configured maximum; reject extra/duplicate fields, query-supplied overrides, malformed/oversized input and invalid dates. A supplied date must be in the future. Values beyond the configured/native cap are capped by the formula, never an extension of access.

HTTP 200 response and downloaded UTF-8 `.license.json` file must contain exactly:

```json
{ "schemaVersion": 1, "token": "<compact offline JWS>" }
```

The **entire serialized artifact** is at most 32768 bytes. Set private/no-store caching and a safe server-generated download filename without keys or caller-controlled header text. Only the signed payload is authoritative; wrapper fields cannot grant access.

Protected header and closed payload, using placeholder identifiers/timestamps:

```json
{
  "alg": "Ed25519",
  "kid": "<configured kid>",
  "typ": "unicis-license-offline+jwt"
}
```

```json
{
  "schemaVersion": 1,
  "iss": "<configured issuer>",
  "aud": "unicis-platform",
  "accountId": "<native decimal account ID>",
  "purpose": "offline-license",
  "iat": 1800000000,
  "exp": 1800003600,
  "jti": "<fresh proof ID>",
  "license": {
    "id": "<stable native license ID as string>",
    "revision": 1,
    "teamId": "<stored platform team ID>",
    "hostingType": "selfhosted",
    "tier": "PREMIUM",
    "expiresAt": 1800086400
  }
}
```

No `nonce`, `request`, `result`, raw key, seats or caller-selected feature list. Follow all common claim typing/ranges from contract sections 2–3. Do not adapt an online token by changing its unsigned wrapper or reusing its protected type.

Errors return safe ordinary API errors, **never an artifact or signed offline denial**: unauthenticated 401; missing permission 403; missing/foreign license the same 404; malformed request 400 (413/415 for size/media); owned but ineligible license 422; disabled/unconfigured/unavailable signer or offline policy 503. Reconcile exact error envelopes with native conventions, document final codes, and test them. A failed export must leave the license usable in its previous state.

## 4. Operator UI and delivery

Add a download action to the existing saved-license screen. Use current authenticated ownership; provide clear reasons for ineligible SaaS/unconfigured/inactive/expired licenses. Recheck everything on the server even if the button was enabled before a license edit.

Use the configured capped lifetime by default, with optional shorter `validUntil`. Show team, tier and effective file expiry. Disable duplicate submission while pending, download the exact artifact on success and show a safe error on failure. Do not render raw proofs into HTML, store them in browser storage or send them to analytics. Deliver the downloaded file manually through the existing customer workflow.

Document the operator steps for issuance and renewal. Explain that changing or revoking the server record does not update a disconnected file; a newly issued file/manual import is required after renewal or tier changes. The existing file expires at its signed deadline with no online outage grace. Unicis import, revision-floor persistence and local clock high-water enforcement are iteration 13, not part of this issuer change.

## 5. Acceptance and interoperability

Use the repository's guarded disposable **MySQL** setup and generated test keys/licenses. No live data, mounts, customer keys or signing enablement. Existing native/online tests must continue to pass.

| Check                                                                                           | Required result                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Active self-hosted Premium and Ultimate                                                         | Real downloaded artifacts contain current authoritative claims and verify in Unicis.                                                                                  |
| Native expiry / policy cap / shorter request                                                    | Each can be the limiting deadline; no artifact exceeds any applicable cap. Integer-second boundary is enforced.                                                       |
| Missing/invalid policy or signing settings, switches disabled                                   | Safe refusal; no unsigned fallback. Online/native behavior stays compatible. Test both modes independently.                                                           |
| SaaS, inactive, expired, unconfigured, invalid revision/expiry or native restrictions           | No artifact; no license mutation.                                                                                                                                     |
| No auth, foreign ID, insufficient native permission, mismatched issuing account                 | Denied before signing; no foreign data or key leakage. Test REST and tRPC ownership paths.                                                                            |
| Caller-supplied tier/team/hosting/key/header or invalid JSON/date/body                          | Rejected without signing or changing authoritative state.                                                                                                             |
| Concurrent export and authority mutation                                                        | Consistent claims/revision under the existing lock; revocation ordered first prevents issuance.                                                                       |
| Repeated export, failed export and renewal                                                      | Fresh `jti` per success; export alone does not change revision/key/expiry. Renewal edits the same native license; its new file contains updated revision/tier/expiry. |
| Payload/signature tampering, wrong team/hosting/issuer/account/key, unknown `kid`, expired file | Existing Unicis verifier rejects. Online/offline tokens cannot substitute for one another.                                                                            |
| Lower revision / retained signing key during rotation                                           | Existing verifier's minimum-revision check rejects an older revision; outstanding files verify while their public key is trusted. No remote key discovery.            |
| UI download and safe failure                                                                    | Exact valid JSON file, accurate expiry, no stale-state authorization, duplicate submission or token logging/storage/analytics.                                        |
| Regression                                                                                      | Online positive and all five signed negative results remain interoperable; native RSA and authority-mutation revision/ownership behavior remain compatible.           |

Extend the existing cross-repository check to call the **actual** `createLicenseVerifier(...).verifyOffline(token, context)` from the Unicis checkout. Use exact expected team, `hostingType: selfhosted`, matching public trust configuration and captured `nowMs` in milliseconds; signed timestamps remain seconds. Include `minimumRevision` checks where applicable. Issuer self-verification alone is insufficient. Read-only verifier invocation needs no platform database, build, migration or import API. If that checkout is unavailable, return synthetic public fixtures with contexts and explicitly mark interoperability pending.

Run relevant backend checks, route/OpenAPI generation, frontend build/check and Docker tests following repository guidance. Regenerate generated files rather than hand-editing them. Separate inherited frontend diagnostics from new failures; a passing build does not prove the type check passed. Keep per-run logs/artifacts in the repository's ignored test-output area.

## 6. Return report and completion boundary

Return one English Markdown **report document** for the user to pass back to the platform agent, named `licensegate-offline-implementation-report.en.md`. The user explicitly requested a document handoff; it may be returned outside the tracked tree if repository guidance excludes one-off reports. Keep durable operator/configuration knowledge in the maintained LicenseGate guides.

Include:

1. Actual repository path, base/current revision, implementation commit or uncommitted status, and changed files. Preserve pre-existing unrelated changes; do not invent a commit.
2. Implemented REST/tRPC routes, authentication/ownership rules, exact request/response/error shapes and UI download steps.
3. Configuration names/validation/defaults, signing-key reuse/rotation/public trust instructions and production lifetime still needing selection. No private keys or real credentials.
4. Authoritative claim source, cap calculation, concurrency/revision behavior and any schema/migration change with justification (none expected).
5. Exact commands/results for backend/frontend/Docker/online regression and actual Unicis offline interoperability. Identify mocked versus real components, inherited failures and unverified deployment facts.
6. Absolute paths to synthetic artifact/public-key/context fixtures and verifier results in ignored test output, or attach them with the report if needed for transfer. No production artifact or signing secret.
7. Compatibility, reproducible image/build instructions, reviewable rollout/rollback notes and any deviation from this specification/contract.
8. What iteration 13 can consume and what remains unfinished. Passing issuer tests does not mean platform import, clock protection or disconnected end-to-end deployment works yet.

Complete the reviewable issuer implementation and report without deploying production, enabling live signing, modifying the Unicis repository or performing its iteration 13. Deployment and key provisioning stay with the deployment owner under separate authorization.
