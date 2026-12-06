# LicenseGate issuer: implementation handoff

Prepared: 2026-11-10. Target: the user's separate LicenseGate source repository.

> Historical implementation handoff. Use the [current v1 contract](licensegate-contract-v1.en.md) for protocol and configuration.

Provide this file **and** [the shared contract v1](licensegate-contract-v1.en.md) to the implementing agent. Keep them together in the LicenseGate repository. The contract is the protocol reference; do not use the original customer draft as implementation instructions.

## Objective and current state

Prepare the copied LicenseGate source for a reproducible Docker build, then implement the signed **online** verification API consumed by Unicis. Deliver the source/deployment baseline and online extension as separate reviewable changes. Production deployment is a separate coordinated action.

Unicis iterations 1–4 are complete: strict JWS verification, encrypted team-scoped persistence, bounded HTTPS requests, periodic refresh, and concurrency/outage handling have passed fixture-based tests. The platform still needs real issuer interoperability and management/enforcement work. Stock LicenseGate does not provide the new signed payload. Its RSA challenge signature is not a signature over license claims.

One license belongs to one team and hosting type (`saas` / `selfhosted`). Premium and Ultimate licenses are issued/renewed manually. Community needs no key. Billing and plan limits remain in Unicis. No seats, payment automation, Community tracking, hardware binding, or instance-wide licenses are added here.

## A. Establish the source and Docker baseline — plan iteration 5

1. Read this repository's own instructions, license/notices, manifests, database schema/migrations, admin flows, and Docker/Compose build configuration. Record the copied commit, upstream reference, local changes, and private-remote status. Preserve upstream history/notices; do not perform an unrelated upgrade.
2. With DevOps, obtain redacted deployed Compose/build configuration, image tags/digests, any source checkout/revision, and database volume/backup/restore information. Dashboard: `https://licensegate.soc.unicis.tech`; observed API: `https://licensegate-api.soc.unicis.tech`. Neither address identifies the deployed commit.
3. Compare the copied source with the deployed baseline. If deployment details are unavailable, mark that comparison unverified and list the exact missing facts. Independent source review, local tests, and extension development can continue against the explicitly recorded provisional base.
4. Build pinned Docker images and reproduce the baseline against an isolated test database. Preserve existing accounts, licenses, existing RSA keys, and configuration. Document migration/rollback compatibility. Do not connect local tests or migrations to production data or replace the live service.

## B. Implement signed online verification — plan iteration 6

Use contract sections 1–4 for the exact wire schema and acceptance rules. Sections 7–8 describe the already implemented **Unicis** storage/runtime; do not copy its eight-field model or worker into LicenseGate.

1. Add authoritative typed issuer data associated with the native license: immutable Unicis `teamId` and `hostingType`, `PREMIUM` / `ULTIMATE` tier, and positive revision. Reuse native license ID, issuing account, activity, and finite expiry. Choose the additive storage design from the actual source schema.
2. Extend the authenticated operator administration flow to set these values during manual issuance and edit tier/expiry/activity during renewal. Keep owner authorization. Native REST, tRPC, and UI mutation paths affecting authority must advance revision consistently in the same transaction. Renewal keeps the license key, ID, and team/hosting binding.
3. Existing records need explicit operator configuration of typed values. Never infer tier from scope, request metadata, or a generic valid result. Unconfigured issuer data produces the signed `UNCONFIGURED` result.
4. Add `POST /v1/unicis/licenses/verify`. The key is in the JSON body, never the URL. Resolve account/license ownership server-side, check authoritative data and binding, and return HTTP 200 with exactly `{ "token": "<compact JWS>" }` for each contract-defined positive or definitive negative result. Preserve existing endpoints and protections; identify any native restriction that needs an explicit contract mapping rather than inventing a result code.
5. Sign complete online responses, including definitive denials, with a **dedicated Ed25519 entitlement key**. The protected header uses exactly `alg: "Ed25519"`, configured `kid`, and `typ: "unicis-license-online+jwt"`. Do not substitute `EdDSA`, reuse the account RSA challenge key, or sign arbitrary caller-selected entitlement claims. Private signing material remains on issuer infrastructure; Unicis receives only trusted public keys/key IDs.
6. Echo the validated nonce and request binding inside signed data. Use integer UTC seconds, a fresh unique `jti`, exact issuer/audience/account, and `purpose: "online-verification"`. Successful `exp` equals native license expiry. Denials use `license: null` and a short response expiry, including when the native license has already expired. All five denial results are specified in the contract.
7. Apply strict request validation and the 32 KiB contract limits. Add the route to API documentation following repository conventions. Redact keys, tokens, signing material, and key-bearing bodies from access/error logs and generated examples. Keep administrative credentials out of the public verification request.

The platform already rejects unknown fields/algorithms/key IDs, wrong account/team/hosting, stale or repeated nonces, and unsigned or malformed replies. Protocol deviations require a concrete proposal and coordinated platform changes; they must not be introduced silently.

## C. Acceptance and return handoff

- Test real signing and HTTP behavior with generated test keys and dedicated local licenses: Premium/Ultimate, same-key renewal/tier update, inactive/expired/not-found/wrong-binding/unconfigured results, correct owner isolation, and malformed/oversized requests. Prove that caller-selected fields cannot grant access and invalid admin ownership cannot mutate licenses.
- Verify revision changes through every relevant native mutation path. Test preservation of existing licenses/accounts and compatibility of existing endpoints. Use isolated databases and containers.
- Prepare an interoperability check against the Unicis contract: the actual issuer's positive and all five negative responses must pass the existing Unicis verifier with the matching nonce/context. Self-verification by the issuer alone is insufficient. Coordinate the cross-repository run if the Unicis checkout is unavailable to the agent.
- Return: base/implementation commits, changed endpoints and migration summary, exact configuration names and secret/public formats, key-ID/public-key distribution instructions, Docker build/run commands, test results, compatibility/rollback notes, and unresolved deployed-version facts. Identify any contract deviation explicitly. Do not return production secrets or real customer keys.

Do not deploy from this handoff alone. Prepare a reproducible image and reviewable rollout instructions for the deployment owner. Enable Unicis online requests only after the signed API is deployed, configured, and interoperable.

## D. Later, separate work

Iteration 12 now has its own [offline issuer specification](licensegate-offline-issuer-handoff.en.md). Its requested implementation is separate from the online scope of this historical handoff; send that specification with contract v1 to the LicenseGate agent.

Offline issuance is plan iteration 12, after this online baseline. Its future contract is section 5: authenticated operator export, `offline-license` purpose/type, self-hosted binding, and finite validity capped by native expiry. Reuse the signer and authoritative data, but do not implement or deploy that endpoint in this online iteration. Unicis offline import is separate platform iteration 13.

Unicis team-management endpoints, UI, access enforcement, quotas, and billing remain in the Unicis repository. This handoff does not authorize changes to those product rules.
