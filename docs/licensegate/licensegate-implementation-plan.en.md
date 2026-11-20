# LicenseGate: implementation plan

Created: 2026-11-08; updated: 2026-11-19.

**Status: iterations 1–4 and local iteration 7 are complete. Iteration 8 includes the existing platform-owned Asset Management operations/read UI, AI execution/UI, and API-key management. The covered Fleet operations are now mediated and license-guarded; the audit batch is complete and framework-specific enforcement remains pending.** Iteration 5 still needs production baseline evidence; iteration 6's signed backend is implemented and verified locally. The user reports the modified issuer is deployed with signing disabled; final trust/HTTPS/signing acceptance is still pending. The [issuer report](licensegate-implementation-report.en.md) covers the separate repository. The platform migration has been applied only to disposable databases; production deployments are unchanged. Continue feature enforcement in separate reviewable batches.

Business rules come from the [agreed Q&A](licensegate-questions-and-answers.en.md). Later agreements override conflicting parts of the [original draft](Licensegate-platform.md). Verified API limitations and deployment findings are in the [research](licensegate-research.en.md). Technical choices below are implementation proposals, not additional customer-approved business rules.

## Scope and constraints

- One release cutover for all teams, as agreed on 2026-11-10. The new resolver uses licenses exclusively; there is no per-team authority selector or transitional access adapter. Prepare paid licenses before the cutover.
- One license per team in SaaS and self-hosted deployments. Count users, administrators, frameworks, and payments per team; do not deduplicate users across teams.
- Preserve the repository's existing Community / Premium / Ultimate allocation and limits. Community does not require a LicenseGate key; Community tracking is not part of this initial plan.
- Keep pricing, Wise payment UI, and manual payment confirmation / paid-license issuance. Online renewal and tier changes are picked up automatically using the same key; offline changes require a newly issued file.
- Use the existing team ADMIN role for license management. No instance-administrator role. Development and production use different teams and paid licenses; there is no staging environment.
- Bind licenses to their team and hosting type, SaaS or self-hosted. Do not add hardware binding, clone detection, or special server-move/recovery flows.
- After license loss, preserve authorized reading and basic export of existing paid data. Block paid mutations and paid background work; preserve users, roles, data, and base access. Block further increases to exceeded quotas.
- Do not introduce a separate prepaid seat pool initially. The platform enforces existing plan caps; added users within the cap can be included in the next payment.

## Iteration order and dependencies

Iterations 1–4 and local iteration 7 are complete. Iterations 5–6 have local source/build/backend evidence; actual SOC source parity, production database history, operator browser acceptance, and deployment remain release requirements. Iteration 7 uses the actual modified issuer source in isolated tests. Test fixtures must not become a production license provider.

| Iteration | Deliverable                                                       | Depends on                                                                   |
| --------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1         | Code inventory and shared protocol design                         | Existing platform repository and agreements                                  |
| 2         | Central entitlement resolver and feature map                      | 1                                                                            |
| 3         | License persistence and signed-data verifier                      | 1–2                                                                          |
| 4         | Online transport, cache, and scheduled refresh with fixtures      | 2–3; no modified LicenseGate required yet                                    |
| 5         | Private LicenseGate source baseline and reproducible Docker build | Customer provides GitLab repository; DevOps provides deployment details      |
| 6         | LicenseGate signed online API                                     | 1 and 5                                                                      |
| 7         | Team activation, recheck, and real online integration             | 3–4 and modified LicenseGate from 6                                          |
| 8         | Server enforcement, delivered by feature group                    | 2 and 7                                                                      |
| 9         | Team quota enforcement                                            | 7–8                                                                          |
| 10        | Client entitlement UI and retained billing flow                   | 7–9                                                                          |
| 11        | MCP and background-operation enforcement                          | 8–9                                                                          |
| 12        | LicenseGate offline file issuance                                 | **After the LicenseGate repository changes in 5–6**                          |
| 13        | Platform offline import and local verification                    | **After offline issuance is implemented in LicenseGate in 12**; also 3 and 7 |
| 14        | Cross-deployment acceptance, migration, and controlled cutover    | 8–13; migration dates decided before production cutover                      |

Iteration 12 may run alongside platform iterations 8–11 once its dependencies are ready. A complete online milestone is available after 7–11; a complete offline milestone additionally requires 12–13. Neither is a production cutover by itself.

## 1. Inventory current access checks and define the shared contract

- [x] Build a feature/action matrix from existing server and client checks: base operations, paid writes, authorized reads, basic exports, paid jobs, and quota changes. Include API routes, server-rendered pages, integrations, and MCP entry points; do not infer plan changes from the draft's examples.
- [x] Use [server plan definitions](../../lib/subscriptions.ts) as the baseline. Record conflicting duplicates in [the client hook](../../hooks/useSubscription.ts), including its different Ultimate user cap, before centralizing them. Identify direct reads of subscription status/plan and environment-based gates.
- [x] Define versioned signed claims: license ID, team ID, hosting type, tier, issuance time, finite expiry, signature/key identification, and token purpose. Derive features and standard quotas from the platform's tier map; an initial prepaid `seats` claim is unnecessary.
- [x] Specify the online request/result contract, authenticated negative results, nonce/freshness checks, and the common claims used for offline files. Use separate concepts for hosting type (SaaS/self-hosted), verification source (online/offline), with one release cutover for all teams. A network outage must not automatically switch a team into offline licensing.

**Complete when:** the inventory and protocol describe each planned enforcement point and distinguish explicit license rejection from transport failure. Exact endpoints and storage names are recorded before dependent coding; no additional customer meeting is required for routine technical choices.

**Completed:** [inventory and discrepancies](licensegate-access-inventory.en.md), [file-by-file source evidence](licensegate-access-inventory.json), [versioned wire/API/storage contract](licensegate-contract-v1.en.md). Runtime enforcement and protocol interoperability remain work for their respective later iterations.

## 2. Introduce one server entitlement resolver

- [x] Add a server-only licensing module and typed tier ordering, state resolution, feature/action permissions, and quota lookup. Preserve current plan allocations, including Community GDPR/MVSP and distinct Premium/Ultimate framework lists.
- [x] Separate licensed write access from continued authorized reading/basic export after license loss. Reuse authentication and team permissions; a license never grants access to another team's data.
- [x] Use licenses as the only paid-access source in the new resolver. Missing/invalid licenses resolve to Community; billing records and environment plan overrides cannot grant paid access. The release will switch all teams together.

**Complete when:** focused resolver tests cover Community, Premium, Ultimate, loss of paid access, and tier ordering without changing existing production behavior. Request handlers can resolve access without calling LicenseGate synchronously.

**Completed implementation:**

- [Server entry point](../../lib/licensing/server.ts) uses Next.js `server-only`; the [pure policy](../../lib/licensing/policy.ts) is reusable by the Node worker. `resolveEntitlement` uses licenses exclusively, checks binding/expiry, and bounds online stale/outage state by the last successful check. Offline state has no online grace and is rejected on SaaS.
- [Feature map](../../lib/licensing/features.ts) adds operation targets; quotas and framework allocation come from the existing `lib/subscriptions.ts` definitions, without another copied plan table. `getQuotaLimit` is lookup only; database quota enforcement remains iteration 9.
- `evaluateAccess` checks matching team membership and the existing RBAC permissions before tier information. It permits authorized existing read/basic export after license loss while rejecting paid write/execute. Feature thresholds come only from the agreed typed map.
- The shared permission predicate now lives in [lib/permissions.ts](../../lib/permissions.ts) and is re-exported from `models/user.ts` for existing consumers. `getCurrentPlan` accepts just its two required subscription fields; its runtime behavior is unchanged. No existing API/UI handler is migrated in this iteration.
- [Policy tests](../../__tests__/lib/licensing/server.spec.ts) use test-only internal snapshots, not signed tokens or a production provider. Snapshot fields ending in `Ms` use milliseconds; wire timestamps remain seconds. Actual signature verification, persistence, refresh I/O, and offline issuance/import are not implemented here.

**Original iteration-2 validation (2026-11-09):** `npm test -- --watchman=false --runInBand` passed all 36 suites / 308 tests. Updated validation after removing the transitional adapter is recorded under iteration 3. Type checking and ESLint for changed code passed. Build/database migrations were not run. Next work: iteration 3, additive persistence and the real signed-data verifier.

## 3. Persist licenses and verify signed data

- [x] Add a minimal team-scoped license model: team primary key, source, encrypted key/proof, successful verification time, last authoritative status, outage flag, and one update version. Derive tier/IDs/expiry/masked suffix on read. Offline clock storage will be added with its enforcement in iteration 13. Keep billing records intact.
- [x] Preserve [Subscription and Payment relations](../../prisma/schema.prisma) and [billing model operations](../../models/subscription.ts). Add a license record rather than destructively repurposing `Subscription`, because the retained Wise flow still uses it.
- [x] Implement strict signature/schema/team/hosting-type/expiry validation using a dedicated entitlement-signing public key. Reject unknown tiers and unsupported algorithms/versions. Use generated test keys and fixtures, not customer license keys or signing secrets.
- [x] Add encryption-at-rest configuration, rotation/version handling, and safe serialization. Raw keys and signed artifacts stay out of normal team responses, browser storage, logs, and source control. Private signing keys and LicenseGate admin credentials remain only on issuer infrastructure.

**Complete when:** migration and persistence work against an isolated database; signature or binding tampering is rejected; serializing a team cannot expose its stored license credentials.

**Completed implementation:**

- [Additive migration](../../prisma/migrations/20261109130000_add_team_licensing/migration.sql) creates only the eight-field `TeamLicense`, with `teamId` as primary key. There is no authority field or enum. Billing tables/operations are untouched. Database constraints enforce a positive update version, source-specific key presence, and unique team ownership; signed claims enforce tier/expiry rules.
- [Verifier](../../lib/licensing/verification.ts) uses Node's native Ed25519 verification over exact compact-JWS segments, closed schemas, configured public keys, canonical encoding, duplicate-key rejection, binding, expiry, revision floors, and online nonce/freshness checks. Verified grants carry private persistence capabilities; JSON copies cannot authorize a save. Issuer interoperability remains iteration 6.
- [Cipher](../../lib/licensing/encryption.ts) encrypts both the raw key and signed proof with AES-256-GCM, separate purpose/team associated data, random IVs, and versioned key IDs. Public-key and encryption-key rotation are independent; configuration loads only when explicitly requested, without initializing licensing secrets until the integration is used.
- [Store](../../models/license.ts) accepts verified grants and retains the historical verification time. Tier, license ID/revision, proof ID, both expiry dates, and display suffix are derived rather than persisted as duplicate columns. The previous authenticated proof supplies revision/idempotency checks; one `version` guards concurrent writes. A damaged prior proof fails closed rather than inventing a revision floor. Same-proof storage is idempotent. Default Prisma omission and an explicit safe DTO hide credentials and artifacts, including nested team queries. Diagnostic timestamps, separate ID, duplicate counters, and speculative clock storage were removed on 2026-11-10; clock persistence/enforcement remains iteration 13.
- No activation API, refresh transport/worker, offline file import, or production authority switch is added. Fleet changes remain with the colleague working on them; this iteration uses the current branch.

**Validation:** 38 Jest suites / 362 tests and 9 native Node PostgreSQL integration tests passed, alongside type checking, scoped ESLint, Prisma validation/generation, and schema comparison. The migration was applied to a disposable local PostgreSQL database initialized from the previous schema; seeded team/subscription/payment data matched before and after; the Team schema has no authority selector. The native integration runner avoids the current Jest/CommonJS incompatibility with Prisma 7's ESM query compiler. The application database and live LicenseGate were not contacted. Next work: iteration 4.

## 4. Implement online refresh and cache behavior using fixtures

- [x] Implement the protocol adapter with HTTPS, bounded timeouts/retries, safe error handling, and no license key in URL paths or query strings. Use the new endpoint contract; do not treat the current public `valid` response or RSA nonce signature as signed license claims. Enforce certificate validation independently of the global Fleet TLS override identified in inventory F09.
- [x] Store verified state durably and add scheduled refresh through the existing [worker](../../workers/worker.ts) and [crontab](../../workers/crontab.ts). Include startup catch-up, manual refresh, concurrency control, and cache invalidation across app processes. No refresh storms or external call on every guarded request.
- [x] Enforce expiry when resolving a request, even between scheduled checks. Outage grace applies only to a previously verified online license and ends no later than signed expiry; failed requests cannot extend it. Authenticated revocation/expiry/binding rejection removes paid write access without outage grace.
- [x] Invalid signatures or replayed responses cannot update trusted state. A failed replacement attempt must preserve a different, currently valid license. Make intervals and grace configurable; use controlled clocks in tests instead of choosing final production durations now.

**Complete when:** fixture-based tests prove renewal on the same key, tier changes, outage/grace exhaustion, expiry, restart recovery, replay rejection, and concurrent refresh behavior. Real integration remains dependent on iteration 6.

**Completed implementation:**

- [HTTPS transport](../../lib/licensing/transport.ts) posts only to the configured HTTPS origin, refuses redirects/compression, caps JSON responses at 32 KiB, and sets certificate/hostname checks explicitly with an independent connection. It rejects an untrusted local certificate even with the Fleet-style global TLS override enabled. Keys remain in the request body; errors contain no request contents.
- [Online client](../../lib/licensing/online.ts) generates a fresh nonce for every attempt, verifies signed positive/negative replies, and retries only transient network/429/5xx failures within configured limits. Defaults are two attempts, 5 seconds each, with bounded backoff. Malformed/replayed/unsigned data cannot refresh a grant.
- [Store](../../models/license.ts) retains all eight fields unchanged. A per-team PostgreSQL transaction advisory lock prevents simultaneous refreshes across processes. HTTPS runs inside a transaction with a bounded timeout; it holds a connection, not a row lock, during that interval. Activation captures the record version before I/O; positive/negative/unavailable results cannot overwrite a later activation or committed refresh. Verified denial capabilities bind team, hosting type, and the checked credential before status persistence.
- [Runtime](../../lib/licensing/runtime.ts) provides internal activation/manual refresh and local entitlement reads. Bad replacement candidates leave the active credential untouched. Every entitlement read loads committed state and enforces current expiry/grace; no process-local grant cache or synchronous network call is used. Public ADMIN APIs/UI remain iteration 7.
- [Worker tasks](../../workers/tasks/license-refresh.ts), startup catch-up, and the dispatcher cron schedule online teams in pages of 100. Per-team queues/job keys serialize work. Dispatcher `preserve_run_at` retains pending retry/cooldown times; completion schedules the next check even after rejection/outage, so an old `verifiedAt` does not cause requests every minute. Offline/deleted teams stop refreshing. Existing non-license worker tasks remain independent.
- Network access defaults to disabled and creates no entitlement. The new issuer endpoint is not live; no production fixture provider is installed. Timing is explicit configuration; `.env.example` gives provisional examples for later release selection. No Prisma schema/migration or Fleet operation changes were required.

**Validation:** 40 Jest suites / 379 tests passed; 29 native integration tests passed across storage, online lifecycle, PostgreSQL locks/version races, durable Graphile job timing, and local HTTPS. Type checks, scoped ESLint, and formatting passed. Real issuer interoperability remains iteration 6. No application database, customer license, or deployed LicenseGate was used. Next work: iteration 5 after the external repository/deployment inputs arrive.

## 5. Establish the private LicenseGate source and Docker baseline

**Dependency: use the user's copied LicenseGate source; confirm the private GitLab remote and deployed baseline with DevOps.** Give the implementing agent the [issuer handoff](licensegate-issuer-handoff.en.md) and [shared contract](licensegate-contract-v1.en.md). A local source copy does not prove that it matches the running Docker image.

- [ ] Obtain redacted Compose configuration, image tags/digests, available source/build paths and revision, database volume details, and backup/restore procedures. Identify what is actually deployed; do not assume it matches current upstream.
- [ ] Populate the private repository with the appropriate upstream history and any existing local changes. Preserve ELv2 notices, mark modifications, and record upstream tracking and the base commit.
- [ ] Reproduce the current version and build versioned Docker images from this repository. Test against an isolated database copy; preserve existing accounts, licenses, and signing keys. Keep rollback artifacts and plan for schema compatibility.

**Complete when:** DevOps can reproduce the baseline from a pinned commit and run it without replacing the live service or losing persistent data. This iteration does not deploy the new licensing protocol.

**Local evidence available:** the issuer agent reports Docker baseline/final image builds, migration over populated synthetic records, rollback compatibility, and source/image hash comparison. The GitLab remote is configured in the local checkout; its implementation was uncommitted at review. Actual deployed images, source parity, migration history, volumes, and restoration evidence remain outstanding. See the [report](licensegate-implementation-report.en.md); do not mark production baseline acceptance complete based on local tests.

## 6. Extend LicenseGate with signed online license data

- [x] Store authoritative Unicis tier, team binding, hosting type, and expiry, with operator editing through the existing administration flow. Do not trust equivalent values supplied by the license holder or logged request metadata.
- [x] Add the versioned online verification endpoint from iteration 1. Put the key in the HTTPS request body, authenticate current results/freshness, and sign the complete relevant response, including definitive negative outcomes. Preserve existing API compatibility.
- [x] Use a dedicated entitlement-signing key, separate from the account's generic RSA challenge-signing key. Restrict algorithms, supply public-key/key-ID configuration, and establish a rotation procedure without distributing private material.
- [x] Verify expiry, deactivation, tier changes, wrong team/hosting type, and safe error/log behavior. Do not let arbitrary challenge data become authoritative signed entitlements.

**Complete when:** an isolated LicenseGate deployment passes real signature and lifecycle checks using dedicated test licenses. The platform can consume the documented contract; production deployment is a separate coordinated step.

**Local backend complete:** the [issuer report](licensegate-implementation-report.en.md) and the platform's fresh cross-repository checks establish v1 interoperability. The existing LicenseGate frontend has inherited type-check failures and still needs operator browser acceptance. Confirm actual SOC baseline, commit/image version, provisioning, and final HTTPS/trust before enabling production requests. Offline issuance is not included.

## 7. Add team-admin activation and connect the real online flow

- [x] Add team-scoped status, activation/replacement, and recheck endpoints with the agreed ADMIN permission, request validation, rate limiting, and audit events. Keep license management available when the team lacks paid access. Add minimal lifecycle logging that does not disappear behind the current [Ultimate-only audit gate](../../lib/retraced.ts).
- [x] Add the team license settings UI: current licensed tier, status, expiry, last successful check, masked key, activation, and recheck. Expose the team identifier needed for manual issuance. Do not add an instance-admin role or a self-service LicenseGate customer portal.
- [x] Connect to the modified service from iteration 6 and verify actual signatures. Changing expiry/tier in LicenseGate must update the platform at its next refresh using the same key; retain the previous valid license if a replacement candidate fails.

**Complete when:** one team's ADMIN can activate and recheck its license, unauthorized users cannot manage it, and team A cannot inspect or change team B's license. Online SaaS and self-hosted licenses cannot cross hosting types.

**Implemented locally (2026-11-12):**

- [Management handlers](../../lib/licensing/management.ts), [session/database wiring](../../lib/licensing/management-server.ts), and the two team-scoped Pages API routes provide GET status, POST activation/replacement, and POST recheck. Real current membership must be ADMIN; OWNER, other roles, and Authorization-header/bearer requests are rejected before license state or network work. Management has no paid-plan prerequisite.
- POST requires the configured `APP_URL` origin, `X-Unicis-License-Request: 1`, and JSON. A bounded raw parser rejects duplicate/extra fields, malformed UTF-8, compression, and bodies over 4 KiB; credentials do not become `req.body`. A shared process budget permits five mutation attempts per team per minute; multiple replicas still need coordinated ingress limiting. Operational JSON lifecycle logs contain only action/time/actor/team/result, independently of the paid audit feature.
- The [settings card](../../components/team/TeamLicenseSettings.tsx) is rendered only for the session ADMIN's current team. It shows team ID/hosting, effective and last confirmed paid tiers, status, expiry, last successful check, and masked key. It clears submitted credentials and reloads committed status after a rejected recheck. The new namespace covers all seven configured languages.
- [Runtime status](../../lib/licensing/runtime.ts) derives display and effective access from one committed row. Invalid replacement candidates preserve the prior credential/proof; authenticated recheck denials persist their terminal state, and later outages cannot restore paid access. No schema additions were needed.
- [Cross-repository integration](../../tests/integration/license-issuer.ts) reads the actual modified issuer checkout and uses a tmpfs MySQL database, temporary PostgreSQL database, generated ephemeral signing key, and trusted loopback HTTPS bridge. It exercises SaaS/self-hosted activation, renewal/tier changes, scheduled refresh, invalid/cross-hosting replacement, revocation/outage, expiry/restoration, and current database role removal. Authentication is a fixture session; production `getSession` wiring and role checks are covered separately by Jest. This is not a live SOC or full browser/NextAuth acceptance test.
- Separate smoke checks start the actual Next.js application against disposable PostgreSQL and authenticate through NextAuth with a temporary signed session JWT. HTTP checks confirm anonymous/OWNER rejection, Community status, same-origin protection, disabled online verification, and one shared budget across the actual activation/recheck routes. Headless Chrome renders the settings card with a real session and confirms Community status and disabled online controls; external browser requests are blocked. The screenshot was visually inspected. This smoke uses online verification disabled, not the deployed issuer.

**Validation:** 44 Jest suites / 436 tests; 29 independent platform PostgreSQL/queue/HTTPS tests plus 10 actual-issuer integration tests (including the parent test); type checking, scoped ESLint, formatting, and real Next.js/NextAuth/Chrome smoke checks. The full i18n checker still fails on exactly the same 300 preexisting issue entries as HEAD; the new namespace adds none. Temporary databases and test services are stopped after validation. The original customer draft is unchanged.

**Release conditions remain:** deploy/configure the reviewed issuer, apply the platform migration through the normal controlled process, verify final-origin HTTPS/public-key provisioning and a production browser session, and select production durations before setting `LICENSEGATE_ALLOW_NETWORK=true`. Existing feature enforcement remains iterations 8–11, and offline support remains 12–13. No customer key or production database/service was changed.

## 8. Apply server enforcement in small feature batches

**Initial Asset Management batch (2026-11-13):** the user initially deferred browser-to-Fleet mediation while the colleague prepared it. The approved 2026-11-19 integration below supersedes that deferral for the covered application requests; independent external work and live acceptance remain separate.

- [x] Add license checks to existing platform-owned Asset APIs, shared authorized server-rendered reads, and read-only UI state. Replace subscription/env authority with the fixed Ultimate feature threshold for this module.
- [x] Apply verified Premium/Ultimate checks to AI execution and metadata-driven chat UI (2026-11-16); preserve existing messages after license loss.
- [x] Require verified Premium/Ultimate for API-key creation, including Bearer/MCP callers; preserve scoped metadata and explicit revocation (2026-11-16).
- [x] Use verified Ultimate for new central Retraced records and retain authorized historical viewing/export after license loss (2026-11-19).
- [x] Integrate `fleet-server-side-api` and guard the covered browser-to-platform Fleet requests, credential changes, and team provisioning (2026-11-19).
- [ ] Complete the independent Fleet schedule/credential inventory and live acceptance (remaining F08 boundary). License loss must not trigger disconnect or retention deletion.
- [ ] Repeat as separate changes for the feature groups identified in iteration 1. Preserve framework-specific access; do not turn the whole compliance module into a paid-only feature when Community includes GDPR/MVSP.
- [x] For this Asset batch, authenticate and check current team/resource permission before the license. Classify secret GET as credential issuance and pending enrollment callbacks as provisioning; enforce in handlers before outbound calls or writes.
- [x] Retain authorized Asset data pages and existing read/export controls after license loss; remove full-page billing redirects. Block covered platform mutations and filter UI mutation affordances. External Fleet operations and the existing export placeholder have the limits recorded below.

**Complete when, per feature batch:** direct API calls cannot bypass checks; Community/base use remains available; Premium cannot perform Ultimate-only writes; licensed access, license loss, and cross-team denial are tested. Update the inventory after each batch.

**Implemented in the current Asset batch:**

- [Node-compatible guards](../../lib/fleet/access.ts), a [Pages server helper](../../lib/asset-management.ts), and [local entitlement lookup](../../lib/licensing/access.ts) use verified state only. Missing configuration, invalid/tampered proof, or unavailable storage grants no paid access. Session membership and RBAC precede license resolution; authorized reads/basic-export decisions do not need licensing I/O.
- Existing bootstrap, new invitations, ensure-secret, secret GET, member sync, reconnect, pending enrollment completion, and service enrollment verification require Ultimate before their covered effects. Callbacks use the stored enrollment team/user and recheck current membership and entitlement at execution. Existing no-op/idempotent enrollment responses remain no-ops. The base identity `connect` route now rejects missing sessions before querying and selects public user fields only; it no longer risks an unscoped query from an undefined session ID. Explicit secret revocation/disconnect, connection status, and existing account recovery remain separate control-plane operations; license loss itself changes none of their state.
- Eleven Asset page loaders now verify current membership/resource read permission through one helper, without a subscription gate. Auditors/members retain dashboard/node reads; settings pages require existing `asset_settings.read`. Middleware keeps authentication and no longer calls billing checks or redirects read pages to pricing.
- `GET /api/teams/[slug]/asset-access` exposes only feature access metadata to a current session member. Shared UI permission affordances disable Asset mutations, retain reads/navigation/base team actions, and observe signed expiry/grace deadlines. Enrollment-secret fields and bootstrap are unavailable without licensed write access. Existing Fleet login can still support historical reads, without automatic unlicensed enrollment/sync/secret creation. The read-only notice is translated in all seven locales.
- `/api/check-plan` retains its legacy response contract but now answers from the verified Ultimate feature threshold. `useHasPlan`, `ASSET_REQUIRED_PLAN`, and the unused public example flag are removed; billing rows cannot grant Asset rights.

**Current limits (updated 2026-11-19):** covered browser manager requests now pass through the allowlisted platform proxy and server guards; unsupported paths/versions are rejected. Independently issued external credentials, preexisting Fleet schedules, and live deployment acceptance remain outside the application-request enforcement proven here. The preexisting `ExportNode` component is a form placeholder that logs/closes rather than generating a PDF/CSV; its implementation is unchanged. Existing implemented data export paths and the policy's basic-export permission are preserved; no new Asset export feature is claimed.

**Validation scope:** unit tests exercise each covered API, RBAC-before-license precedence, callbacks, current membership, Premium denial, read-only metadata, UI controls/expiry, and absence of side effects on denial. PostgreSQL integration uses actual encrypted signed grants, active Ultimate billing without a license, tampering, local expiry without a worker, and signed revocation without disconnection, data deletion, or user removal. Actual Next.js/NextAuth HTTP and mock-backed Chrome checks cover read pages and license transitions. These isolated tests do not contact production Fleet or apply the application migration.

**Results (2026-11-13):** 49 Jest suites / 519 tests pass; 34 platform PostgreSQL/queue/HTTPS integration tests pass (the optional actual-issuer test is skipped because issuer code was not changed in this batch). Type checking, scoped ESLint, formatting, and actual Next.js/NextAuth/Chrome checks pass. HTTP checks cover eight unlicensed operations, Premium denial, current membership, and billing/env non-authority. Browser checks verify existing assets/queries in Community and revoked states, Ultimate mutation controls, and nonmember 404; screenshots were inspected. The full i18n checker retains exactly 300 preexisting issue entries with no additions. Temporary test credentials/data are removed and the test services stopped afterwards.

### AI batch — 2026-11-16

- [AI access](../../lib/ai/access.ts) checks current database membership and the existing `team.read` permission before resolving local verified entitlements. All four existing team roles retain AI eligibility with Premium/Ultimate; no new role or bearer authentication is introduced.
- [`POST /api/chatbot`](../../pages/api/chatbot.ts) accepts the same conversation and success envelope. It resolves the requested slug from current membership and checks `aiChat` as an **execute** operation immediately before invoking the configured model. Community, invalid, expired, revoked, or exhausted-grace state cannot start inference. Billing/subscription objects and caller-supplied plan/team IDs grant nothing. The response is private/no-store; license denial is `403 LICENSE_REQUIRED` with required tier `PREMIUM`. Provider/internal failures return a generic 503 without provider credentials or database details. Unsupported methods now correctly advertise `Allow: POST`.
- [`GET /api/teams/[slug]/ai-access`](../../pages/api/teams/[slug]/ai-access.ts) exposes only team-bound tier/status/execute permission and expiry/grace dates to current session members, with no-store caching. No keys, tokens, model requests, or billing data are returned.
- The [chat](../../components/shared/shell/AiChat.tsx) uses that metadata rather than raw subscription state. Sending is disabled while loading, unavailable, unlicensed, or submitting. Polling and a [shared deadline hook](../../hooks/useLicenseDeadline.ts) observe license expiry/grace; Asset retains the same deadline behavior through this hook. A server 403 revalidates metadata. Existing in-memory messages remain visible after license loss and sending resumes after renewed access arrives. Team changes reset local history, abort the pending browser request, and discard its response. There is no new conversation persistence. A model request already started with valid access may finish; browser cancellation does not promise cancellation of remote computation.
- Four new strings cover all seven locales. The OpenAPI chatbot description now documents the team slug and license requirement; no signed protocol or database schema change is needed.

**AI validation:** 52 Jest suites / 575 tests pass, including 56 new API/hook/component tests for current membership, tiers/status, billing non-authority, provider non-invocation on denial, expiry/grace timers, read-only history, renewal, duplicate submissions, and team switching. Five new PostgreSQL integration tests exercise real encrypted signed grants, pending/active billing separation, expiry without a worker, tampered proof, and signed revocation without removing team data. Type checking, scoped ESLint, formatting, and diff checks pass. The i18n checker has the same 300 preexisting issues as HEAD, with no additions. Model responses are mocked in handler/component tests; PostgreSQL tests use the actual verifier/store/runtime and no model calls. Production AI, LicenseGate, and application databases are untouched; the temporary local database is stopped after validation.

### API-key batch — 2026-11-16

- [Management authorization](../../lib/api-keys/server.ts) preserves session and existing team-bound Bearer authentication. It validates slug/availability and current resource permission before licensing. Session ADMIN/OWNER roles retain existing business permissions; MEMBER/AUDITOR cannot manage keys. Bearer authentication still requires a valid, unexpired team key and a current ADMIN context, as before. Authentication may update `lastUsedAt`; that control-plane write is not new credential issuance or a license grant. These handlers no longer load a subscription as part of authorization.
- [`POST /api/teams/[slug]/api-keys`](../../pages/api/teams/[slug]/api-keys/index.ts) checks verified local `apiKeyManagement` access immediately before generating and storing a new key. License denial is `403 LICENSE_REQUIRED` with tier `PREMIUM`; active/pending billing, deployment enablement, and caller-supplied plan/team fields cannot grant rights. Parsed JSON (including MCP requests) and the previous text JSON body are accepted; only the trimmed, bounded name is used. The success envelope stays `{data:{apiKey}}` and returns the raw credential once, with private/no-store headers. Only its hash is stored.
- GET retains its `data` array of safe key metadata and adds `access` with team/tier/status/read/create/revoke/expiry/grace information. Stored hashes and credentials remain excluded. Reading and explicit DELETE revocation require existing RBAC and an enabled deployment feature, but no paid license. [Deletion](../../models/apiKey.ts) is now an atomic `id` **and** authorized `teamId` filter; other-team and absent IDs both return 404. License loss does not delete keys or make every authenticated request paid-only. Full entitlement coverage of other API/MCP operations remains their separate batches and iteration 11.
- The [page](../../pages/teams/[slug]/api-keys.tsx) now checks current session membership/RBAC and deployment availability without a subscription paywall or licensing I/O. For existing settings-page consumers, `getTeamAccess.teamFeatures.apiKey` now describes deployment availability independently of billing; other feature fields retain their existing behavior until their batches migrate. Navigation combines that availability flag with resource-read permission, retaining the link after downgrade and hiding it for disabled deployments. The flag never authorizes paid creation.
- The [shared list/access hook](../../hooks/useApiKeys.ts) uses one SWR cache, 30-second refresh, team-ID matching, and the existing expiry/grace timer. The UI retains key metadata/revocation, disables creation including an already-open form after access loss, refreshes access after a server 403, and keeps a newly issued one-time secret available until the dialog closes. Switching teams resets the dialog/secret and aborts/discards its pending request. No separate rotation endpoint exists or was introduced; replacement is new-key creation followed by explicit old-key revocation. One new string covers all seven locales and OpenAPI documents the compatible response addition and scoped DELETE.

**API-key validation:** 57 Jest suites / 652 tests pass, including 77 new API/page/hook/component/helper tests. These exercise actual key generation/hashing and Bearer verification with mocked storage, current RBAC before licensing, valid tiers/grace/terminal states, unchanged metadata/revocation, cross-team deletion, both POST body formats, expiry timers, stale dialogs, one-time secrets, and team switching. Six new disposable PostgreSQL tests use the actual verifier/encrypted store/runtime, real credential hashes, and Bearer verification: billing non-authority, Premium/Ultimate issuance, expiry, signed revocation, damaged proof, and team-bound deletion. Type checking, scoped ESLint, formatting, diff, and OpenAPI checks pass. i18n retains exactly the same 300 preexisting issues as HEAD with no additions. No live LicenseGate/Fleet/MCP service or application migration is used; the temporary database is emptied of fixture data and stopped after validation.

### Fleet server integration — 2026-11-19

- Integrate colleague commit `de58173c475156174d7eee59f984919e122184f8` (`fleet-server-side-api`). Resolve all five conflict files by preserving both the existing license/RBAC gates and incoming server cookie/authentication changes. Bootstrap, reconnect, enrollment, authorized reads, and explicit revocation retain their agreed behavior.
- The [proxy policy](../../lib/fleet/proxyPolicy.ts) explicitly classifies data reads, paid writes, and distributed execution. The [proxy](../../pages/api/fleet/[...path].ts) authenticates the session, resolves the allowlisted path, and uses one existing Asset guard for current membership/RBAC plus local entitlement before real or server-mock handling. Reads do not require licensing I/O. Every covered manager mutation and distributed execution requires Ultimate; caller-supplied tier/team fields do not change the authorization target.
- [Secret POST](../../pages/api/fleet/secret.ts) checks Ultimate and the existing create/update permission for order/renew before any remote request. Secret GET remains capability issuance requiring Ultimate; explicit DELETE remains a permission-only security operation. [Fleet-team POST](../../pages/api/fleet/team.ts) requires Ultimate before provisioning; existing authorized GET metadata remains available. Typed license denials return `403 LICENSE_REQUIRED` and do not expire the Fleet cookie, disconnect the integration, or schedule deletion.
- Preserve the incoming transport improvements: browser manager calls use relative platform routes; Fleet access tokens are issued/expired through server HttpOnly cookies; tokens are excluded from the login/bootstrap JSON envelopes. The process-wide TLS verification bypass and browser token/header logging are removed. Deployment must provide `FLEET_API_URL` and valid trust for HTTPS Fleet connections. Existing independent remote credentials/schedules still require their own inventory and acceptance checks.
- **Validation:** 63 Jest suites / 732 tests pass, including 50 new route tests and one new policy-classification test. Tests cover all 16 manager mutation forms at Community/Ultimate, Premium denial, secret order/renew and team provisioning, terminal states, current team/RBAC ordering, read preservation without licensing I/O, mock-mode enforcement, and revocation without cookie removal. Incoming forwarding tests now use an explicit licensed fixture; password-change tests explicitly configure and restore their fake service token rather than depending on local secrets. TypeScript, scoped ESLint, formatting, merge-index and diff checks pass. i18n retains the same 300 preexisting issues as HEAD with no additions. Upstream/storage are mocked for this wiring batch; no live Fleet/LicenseGate, application migration, or production deployment is used. Existing signed-state integration coverage remains in `tests/integration/license-assets.ts`; live acceptance still depends on signing/trust configuration.

### Central audit batch — 2026-11-19

- [Audit recording](../../lib/retraced.ts) resolves current verified Ultimate before calling Retraced's publisher. All 14 existing call sites drop their `subscriptionPlan` authority: 13 ordinary sends and one prepared team-deletion event. Pending/active billing, caller-supplied plan fields, Premium, or deployment enablement cannot grant recording. The availability switch and provider configuration can still disable the integration; base business operations continue regardless of paid audit eligibility.
- A single-use internal `prepareAudit` closure handles the destructive team-delete path. The already-authorized request captures eligibility before the TeamLicense cascade, then publishes only after deletion succeeds. Failed deletion emits nothing; an in-flight eligible deletion can finish its one final record after its license row is removed. No serialized/browser capability, new persistence field, or general stale entitlement fallback is introduced.
- [Historical page](../../pages/teams/[slug]/audit-logs.tsx) verifies the actual session, valid slug, current membership, and existing `team_audit_log.read` permission before requesting a group/actor-bound viewer token. ADMIN and OWNER retain their existing eligibility; MEMBER/AUDITOR are denied. The subscription paywall is removed. SSR token-bearing responses are private/no-store and the viewer is rendered only when its team ID matches the currently loaded team. Provider errors become safe translated errors.
- [Audit status](../../pages/api/teams/[slug]/audit-access.ts) exposes only current tier/status/recording eligibility and expiry/grace dates to authorized session readers. The [hook](../../hooks/useAuditAccess.ts) uses team matching, polling, and the existing deadline timer. Recording loss/unavailable metadata leaves the historical viewer mounted; renewal clears the paused notice. Existing viewer/export behavior and group-admin viewer scope are retained. Deployment availability, rather than billing, controls navigation; the flag never grants publication.
- Central Retraced events are the Ultimate feature. Existing task/privacy/risk/framework history and local license lifecycle/security/operational logging keep their separate behavior. Delivery remains the existing best-effort background pattern; failures are caught with action/team-only local diagnostics, without provider errors, keys, or event payloads. No durable outbox, new queue, delivery retry policy, or provider API rewrite is introduced in this batch; those execution/operational concerns remain part of iteration 11 and release acceptance.
- **Validation:** 67 Jest suites / 780 tests pass (48 new audit service/page/API/hook/controller/availability cases). Six new PostgreSQL/loopback HTTP tests use real encrypted signed grants, actual TeamLicense cascade deletion, and the installed Retraced SDK, including its event-hash validation. They cover billing non-authority, Premium/Ultimate, expiry without a worker, tampering, signed revocation, preserved viewer-token issuance, and the final deletion event. Type checking, scoped lint, formatting and diff checks pass. Three strings cover all seven locales; the i18n checker retains exactly the same 300 preexisting issues as HEAD with no additions. The HTTP provider/viewer token is a local fixture, not a deployed Retraced acceptance test. Live viewer/export behavior, token lifetime and durable delivery assumptions still need release validation. No live issuer/Retraced or application migration/deployment is used; temporary fixture data/services are cleaned up after testing.

**Next:** finish iteration 8 with framework-specific enforcement, then iteration 9 quotas. Complete external-work inventory and live Fleet/issuer/Retraced acceptance before claiming full production acceptance.

## 9. Enforce user, administrator, and framework limits per team

- [ ] Resolve quotas from the same entitlement service. Count team memberships in the platform database; the same person counts separately in each team. LicenseGate supplies the tier, not a live count of platform members.
- [ ] Cover invitation creation/acceptance, direct additions, role changes, existing directory-sync/SSO provisioning paths, bulk operations, and framework selection. Recheck at the actual mutation and handle concurrent additions; an invitation check alone is insufficient.
- [ ] Preserve existing invitation-reservation and role-counting semantics, documenting/correcting implementation defects encountered without inventing new plan rules. After downgrade, preserve existing users/roles/framework data and allow usage reduction; block further increases to exceeded quotas.

**Complete when:** boundary and concurrent-mutation tests cover all discovered entry paths, expired invitations do not consume reservations incorrectly, and no downgrade deletes users or silently demotes roles. Billing still counts each team's members independently.

## 10. Unify client entitlement UI and preserve manual billing

- [ ] Adapt [check-plan](../../pages/api/check-plan.ts), [has-plan](../../pages/api/has-plan.ts), [team access](../../lib/teams.ts), client hooks, and [UpgradeGate](../../components/shared/UpgradeGate.tsx) to server-resolved entitlements. Preserve existing endpoint consumers' contracts or migrate them together; do not derive effective access from browser subscription objects.
- [ ] Remove duplicated client access decisions and plan environment flags after their consumers migrate. Show read-only/license-loss state without blocking authorized reading/basic export. Add required translations.
- [ ] Keep [pricing](../../components/billing/Pricing.tsx), [Wise payment](../../components/billing/WisePaymentCard.tsx), and the [billing request API](../../pages/api/teams/[slug]/billing.ts). Distinguish a requested/billed plan from the currently licensed tier. A billing request, `PENDING` row, payment link, or locally changed subscription must not unlock paid features after the release cutover.

**Complete when:** browser UI and server decisions agree, the current per-team payment request still works, and renewal/tier updates appear without re-entering the key. Client manipulation cannot grant server access.

## 11. Cover MCP and background operations

- [ ] Audit [MCP tools](../../src/mcp-server/src/tools) and their [API client](../../src/mcp-server/src/services/api.ts). Reuse guarded platform endpoints; ensure bearer-token entry paths receive equivalent team/resource/license checks and retain useful errors.
- [ ] Inventory [worker tasks](../../workers/tasks) and any other integrations/cron entry points. Gate paid business work at execution time, including already-queued jobs; do not disable the worker wholesale or block base/maintenance tasks solely because licensing changed.
- [ ] Make blocked/paused paid work observable and safe to retry. Check entitlement again on execution after renewal; preserve idempotency and customer data.

**Complete when:** MCP or queued jobs cannot bypass paid-write restrictions after license loss, while authorized reads, base jobs, and essential maintenance still work according to the feature/action inventory.

## 12. Implement offline file issuance in LicenseGate

**Only after the corresponding LicenseGate repository and signing changes in iterations 5–6. The current stock API cannot issue these files.**

- [ ] Add an operator-only export action in the same LicenseGate service. Read the authoritative active paid-license record and sign its common claims for offline use; do not accept caller-selected tiers or bindings.
- [ ] Bind the artifact to the self-hosted team, include its purpose/version/key ID, and cap its finite validity by both license expiry and a configurable offline lifetime. The exact lifetime remains deferred; do not issue permanent tokens.
- [ ] Add operator instructions for manual delivery and reissuance after renewal/tier/expiry changes. Record issuance without logging the artifact or key. Explain that an already exported artifact cannot learn about server-side revocation while disconnected; its finite expiry bounds access.

**Complete when:** an authorized operator can issue a valid test artifact, an expired/revoked record cannot produce one, modified claims fail verification, and unauthorized export is denied. No second signing service is introduced.

## 13. Import and enforce offline licenses in Unicis

**Only after LicenseGate offline issuance is implemented in iteration 12. Before that, local fixtures can test components but do not demonstrate a working offline issuance flow.**

- [ ] Add ADMIN-only file import/replacement and safe status display to the existing team license screen. Validate signature, issuer/key, schema, offline purpose, team, hosting type, and expiry before committing any state. A bad import must not destroy the existing valid license.
- [ ] Feed verified offline claims through the same resolver, guards, and quotas. Offline mode must make no outbound LicenseGate calls or require other online services for licensing. Evaluate expiry on access and after restarts, independently of scheduled refresh.
- [ ] Add the necessary clock high-water storage together with local clock observation and tolerated rollback behavior; avoid unused persistence fields before this iteration. No online outage grace extends an offline file beyond its expiry. New files are manually imported after renewal or tier changes.

**Complete when:** a real file issued in iteration 12 works with outbound networking disabled; wrong team/type, wrong key, tampering, expiry, and clock rollback are handled; authorized reading/basic export remains available after paid access ends.

## 14. Verify all deployments and prepare controlled cutover

- [ ] Run the acceptance matrix below with isolated test licenses and databases. Exercise SaaS, online self-hosted, and genuinely disconnected self-hosted; testing only a hidden inbound URL is insufficient.
- [ ] Before production cutover, select configurable check/grace/offline durations and finalize the deferred migration dates, provisioning, and customer instructions. Inventory existing paid teams, issue per-team licenses manually, and prepare/verify their activation as part of release preparation.
- [ ] Perform one release cutover for all teams. All guarded entry points must use the license resolver in that release; remove obsolete subscription-based access checks and plan flags as their consumers migrate during development. Keep billing/payment records and UI. There is no per-team authority selector or fallback to billing after license loss.
- [ ] Document image/configuration versions, database migration/backup compatibility, operational logs, public-key rotation, refresh-worker operation, and rollback. Deployments and customer migration are future execution steps, not actions authorized by this planning document.

**Complete when:** all scenarios pass, every inventory entry is covered, billing still works, and the production cutover can be performed without deleting customer data or losing existing license records.

## Acceptance matrix and validation

| Scenario                            | Required result                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| No valid license                    | Community/base access; paid writes denied; authorized reads/basic export preserved where applicable                  |
| Premium / Ultimate                  | Existing tier allocation and quotas; Premium does not unlock Ultimate-only writes                                    |
| Same key renewed or changed online  | Updated tier/expiry after refresh, without manual file replacement                                                   |
| Current license revoked/expired     | Paid writes/jobs stop after detection; known expiry enforced locally; no outage grace for an authenticated rejection |
| LicenseGate outage                  | Only previously verified online access survives within grace and signed expiry; never-verified keys gain nothing     |
| Signature/binding/replay attack     | Reject malformed, unsigned, tampered, wrong-team, wrong-hosting-type, or stale online proof                          |
| Cross-team or role misuse           | No unauthorized access to license state or management actions; development and production teams remain separate      |
| Quota boundaries / downgrade        | Prevent quota growth, including concurrent paths; preserve existing users, roles, data, reads, and base access       |
| Offline file                        | Works without outbound access after iteration 12; expiry/clock checks apply; renewal requires a new imported file    |
| Billing or environment manipulation | A billing-plan change or obsolete plan flag cannot override LicenseGate access decisions                             |
| Stored secrets                      | No raw keys in ordinary API responses, logs, browser storage/bundles, or request URLs                                |

Verification accompanies each iteration; do not defer all tests until the end. Extend [plan endpoint authorization tests](../../__tests__/pages/api/plan-security.spec.ts), add focused resolver/protocol/guard tests, and use integration tests for actual issuer/import behavior. Run relevant Jest suites and lint/type checks for code changes; run i18n checks for UI changes. **The current `npm run build` also runs database migrations**, so validate builds only against an explicitly isolated test database. No code tests or production API changes are required to deliver this planning document.

## Explicitly deferred

Community tracking, prepaid seat caps, payment automation, commercial proration rules, exact configurable durations, migration dates, and clone/machine binding are not silently added to the initial scope. Migration dates and operational durations must be selected before the relevant release/cutover; they do not block the early iterations or change the agreed architecture.
