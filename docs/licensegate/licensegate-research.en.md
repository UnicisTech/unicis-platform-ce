# LicenseGate: initial technical research

Updated: 2026-11-09; live API checks: 2026-11-07.

Status: online lifecycle checks completed with a dedicated test license: Premium validation, scope rejection, deactivation, expiry, recovery, and an owner-applied change to Ultimate on the same key. RSA challenge signatures were verified using the supplied public key. Team/installation binding, offline issuance, and the deployed commit remain unverified. Business decisions are recorded in the [Q&A](licensegate-questions-and-answers.en.md).

## Deployed API

- Dashboard: `https://licensegate.soc.unicis.tech`.
- API: `https://licensegate-api.soc.unicis.tech`.
- The API address was read from the dashboard's [public configuration bundle](https://licensegate.soc.unicis.tech/_app/immutable/chunks/public.29992118.js), then checked directly over HTTPS. No login was used.
- The original draft uses the dashboard address for `LICENSEGATE_BASE_URL`; the backend address above is the observed API host. The deployed commit is unknown.

The initial checks used synthetic account ID `0` and a deliberately invalid key, not a customer license. Results are summarized below; raw observation files are no longer retained.

| Check                             | Observed result                               |
| --------------------------------- | --------------------------------------------- |
| GET verification                  | HTTP 200, `valid: false`, `result: NOT_FOUND` |
| POST verification                 | HTTP 200, `valid: false`, `result: NOT_FOUND` |
| POST with `deviceId`              | HTTP 422: excess property                     |
| POST with an object in `metadata` | HTTP 422: expected string                     |

These initial observations establish endpoint reachability and input validation. The following checks used the user-provided dedicated Premium license.

## Live license lifecycle and RSA verification

Account ID: `5`; test key last four characters: `086d`. The complete license key is not stored in this repository. Signatures were checked using the supplied RSA 2048-bit public key. The license key was unchanged during the lifecycle checks. Its final observed state on the check date was valid with scope `unicis:ultimate` after the owner restored a future expiry.

| Check                                                               | Observed result                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Scope `unicis:premium` with challenge                               | `VALID`; signature verified                                                       |
| Scope `unicis:ultimate` with the Premium key                        | `LICENSE_SCOPE_FAILED`; no signature                                              |
| Missing scope or unrelated scope                                    | `LICENSE_SCOPE_FAILED`; no signature                                              |
| Correct scope without challenge                                     | `VALID`; unsigned response                                                        |
| Correct scope with a fresh challenge                                | `VALID`; fresh signature verified                                                 |
| Owner disables the test license; correct scope and challenge        | `NOT_ACTIVE`; no signature                                                        |
| Owner enables it with a past expiry; correct scope and challenge    | `EXPIRED`; no signature                                                           |
| Owner restores future expiry and changes scope to `unicis:ultimate` | `VALID`; RSA signature verified with the same public key                          |
| Old scope `unicis:premium` after that change                        | `LICENSE_SCOPE_FAILED`; no signature                                              |
| Modified challenge or modified signature                            | Local signature verification rejected both                                        |
| Unrelated public key                                                | Local signature verification rejected it                                          |
| Changed JSON result with the original challenge/signature           | Challenge verification still passed; JSON result is not covered by that signature |

Verification used `RSA-SHA256` with PKCS#1 v1.5 padding. The unchanged challenge signature after editing JSON confirms the limited signature coverage; it does not authenticate the edited JSON. A verifier must explicitly request and validate a fresh challenge, and this protocol must not be treated as a signed entitlement snapshot. Deactivation and expiry were tested against LicenseGate itself; platform caching, grace, and downgrade behavior are not implemented or tested by these requests.

An Ultimate license failing a Premium scope check does not change the product's tier hierarchy: the platform must resolve the licensed tier first, then apply `PREMIUM < ULTIMATE` to feature access. LicenseGate performs exact scope matching only.

## Public implementation

Reviewed upstream commit: [`f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c`](https://github.com/DevLeoko/license-gate/commit/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c). It is a reference version, not an identified deployed version.

On 2026-11-08, GitHub's public commits API confirmed that this is still the upstream `main` commit. This does not identify the code running on the SOC server.

The review covered all 26 TypeScript files under `backend/src`, including REST and tRPC routes, plus 3 relevant frontend files at the pinned commit above. The tRPC [license router](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/routers/license.ts) provides CRUD, listing, and counts; it has no offline issuer. JWTs in the [authentication utility](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/utils/authenticator.ts) are session and email tokens, not offline licenses.

| Area             | Finding                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verification     | GET and POST both use `/license/{userId}/{licenseKey}/verify`. Both put the key in the URL. The earlier suggestion that POST was unsupported was incorrect. [Verification controller](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/routers/public/license-verify.controller.ts).                                                    |
| Public response  | Returns `valid`, `result`, and optional `signedChallenge`; it does not return tier, expiry, team, or seats. [API schema](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/open-api.json).                                                                                                                                                           |
| Data model       | Has scope, expiry, activity, and IP/rate restrictions. No dedicated tier, seats, or team/device binding fields. Request `metadata` is logged text, not stored entitlement metadata. [Database schema](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/prisma/schema.prisma).                                                               |
| Scope            | Exact string comparison, not a tier hierarchy. A license without a scope has no scope restriction; a generic valid response must not automatically imply Ultimate. [Verification logic](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/controller/verify-license.ts).                                                                 |
| Signature        | RSA signs the caller's challenge only after a valid check. Tier, expiry, and team are not signed claims; invalid results are unsigned. This signature must not be reused as an offline entitlement token whose claims the caller chose. [Signing logic](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/controller/verify-license.ts). |
| Administration   | License creation, updates, and full-record retrieval require an admin API key. Those credentials must stay on Unicis infrastructure. [Admin controller](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/backend/src/routers/public/license.controller.ts).                                                                                         |
| Offline issuance | No offline-license issuer was found in the complete reviewed backend, including REST and tRPC, or the selected license/account UI. Custom deployed extensions remain unknown.                                                                                                                                                                                                             |

## Licensing, paid offerings, and a private source copy — 2026-11-08

The [upstream license](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/LICENSE) is ELv2, not Apache-2.0. It permits modification and private use without requiring publication of changes. Preserve its license/notices and mark modified copies. Do not bypass protected features or provide substantial LicenseGate functionality as a hosted service to third parties.

The [pricing page](https://licensegate.io/) lists self-hosting separately from free Early Access cloud and Enterprise infrastructure/support/custom work. It does not list a subscription requirement for our self-hosted extension. No LicenseGate paid-plan gate was found in the reviewed backend; the `premium` example refers to customer-defined scopes.

Assessment: using LicenseGate to issue and verify Unicis licenses appears consistent with component use, rather than offering customers a general licensing service. The [ELv2 FAQ](https://www.elastic.co/licensing/elastic-license/faq) supports this distinction. This is an interpretation of published terms, not project-specific permission from its author. Adding Unicis signed-data issuance must preserve existing protections.

Recommendation, not yet implemented: maintain a separate private repository with upstream history and build our Docker images from pinned commits. GitHub's [fork visibility rules](https://docs.github.com/en/pull-requests/reference/forks) keep public-repository forks public; use an independent private repository populated through [duplication](https://docs.github.com/en/repositories/creating-and-managing-repositories/duplicating-a-repository), with an upstream remote for updates.

## Existing Docker deployment and proposed update path

The owner confirmed that a colleague deployed LicenseGate through Docker on the SOC server; there is no existing company-maintained LicenseGate repository. The running image versions, build inputs, and local modifications remain unknown.

The official [Docker guide](https://docs.licensegate.io/self-hosting/docker) clones the source before building. Its [Compose file](https://github.com/DevLeoko/license-gate/blob/f7c30cfe5125c0364c3eb3cb9bded5122a2b9d3c/docker-compose.yml) builds API/frontend locally and stores MySQL data in a persistent volume. The colleague may therefore still have a source checkout even without a company repository.

Before choosing the base version, request the redacted Compose configuration, image names/tags/digests, any source/build directory and Git revision, and database-volume/backup details. Secret values and private signing keys should not be pasted into chat or committed.

Then reproduce the current deployment, build the modified images from our private source copy, and test against an isolated database copy. Preserve existing licenses, account signing keys, configuration, and persistent data. Back up before applying schema changes and prepare a rollback compatible with those changes. Continue using Docker on the existing server; a new hosting provider or second licensing service is unnecessary. No repository creation, implementation, or deployment has been performed.

## Agreed delivery model — 2026-11-08

Use the same authoritative signed license data online and offline, including at least tier, team ID, expiry, and deployment type (SaaS or self-hosted):

- Online SaaS and self-hosted deployments automatically refresh the data through the API during regular checks. After an operator renews or changes a license in LicenseGate, the platform obtains updated data using the existing key. Manual file replacement for online renewals was rejected.
- Offline deployments import an operator-issued signed file. Renewing the license or changing its tier or expiry requires a new file and manual import; an installation without connectivity cannot obtain those changes automatically.

This requires extending the existing LicenseGate service to return signed license data online and provide an operator-only file export offline. The current verification response and its challenge signature do not provide this functionality. The exact payload and endpoints remain technical design work. Team binding and prohibiting license transfers between SaaS and self-hosted are agreed. Development and production use different teams and do not share paid licenses; there is no staging environment. Dedicated server-move/recovery flows and clone detection are deferred in Q&A #23, without hardware binding at this stage. A copied team ID and key cannot identify which copy is in use; preventing simultaneous copies is outside the current implementation scope.

## Offline issuance: conclusion and next step

The reviewed standard implementation does not provide the requested offline issuance feature. There is no existing company repository to request access to; identify the running Docker images and any local source through the colleague responsible for deployment. Dashboard access alone does not identify backend customizations.

If the deployment uses the standard implementation, add the export and online signed-data response within that existing backend, following the agreed model above. Read authoritative license data, bind it to its team and deployment type, and sign the complete payload. A dedicated entitlement-signing key must be separate from the existing generic RSA challenge-signing key. Platform verification uses the corresponding public key. The direction is agreed; the private source copy and Docker update path above are recommendations, not completed work. The fallback signing requirement is already identified in sections 6.3 and 12.1 of the [original draft](Licensegate-platform.md).

## Remaining integration work

1. Design the exact signed-data schema and API endpoints for the agreed automatic online refresh and manual offline import. Clients must not receive admin credentials. Scope encoding alone does not provide the complete signed data.
2. Identify the running Docker images, available source, and customizations with the deployment owner. Establish a version-controlled base for our modifications. Prepare the signed online response and operator-only export within the existing service. Construct claims from authoritative server-side data, not a caller-supplied challenge.
3. Use a dedicated signing key for the new online data and offline files, such as the draft's Ed25519 key. Do not reuse the account's generic RSA challenge-signing key, which signs caller-selected challenges.
4. Verify signatures, team and deployment-type binding, expiry, automatic online renewal/tier refresh, and offline file replacement. Hardware binding and clone detection are outside the current scope; do not make them prerequisites for this work.

The simpler agreed billing approach does not require a prepaid `seats` field: count team members for the next payment and enforce the existing plan's user limit locally. The delivery model is agreed; the deployed source, exact contract, and implementation remain to be verified or completed.
