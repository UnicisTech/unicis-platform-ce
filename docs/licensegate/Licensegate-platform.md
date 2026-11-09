# Unicis Platform: LicenseGate Licensing, Technical Specification

Status: Draft for dev team review
Date: 2026-10-09
Owner: Platform / Security
LicenseGate instance: https://licensegate.soc.unicis.tech

## 1. Decision and scope

LicenseGate is the **only** license authority for every deployment:

| Deployment                        | Applies                             |
|-----------------------------------|-------------------------------------|
| SaaS hosted on Unicis infra       | Yes                                 |
| Self-hosted, online               | Yes                                 |
| Self-hosted, offline / air-gapped | Yes (signed offline token, see 6.3) |

Rules:

1. Only two paid tiers exist: **PREMIUM** and **ULTIMATE**. Everything below Premium is the base (unlicensed) feature set.
2. A paid feature is enabled **only after** a license key has been verified by our LicenseGate server, or by a valid signed token issued by it.
3. No verified license means base features only. The platform fails closed.
4. Remove or deprecate all other plan sources (Stripe/Wise subscription logic, env flags like `ASSET_REQUIRED_PLAN`) once migrated. See section 9.

## 2. Existing touchpoints to replace or adapt

Verify against the code before starting:

- `lib/subscriptions.ts` (`getCurrentPlan`, `hasRequiredPlan`, `normalizeSubscriptionPlan`): becomes the single entitlement entry point.
- `models/subscription.ts` and the `Subscription` model in `prisma/schema.prisma`: repurpose for the license record.
- `pages/api/check-plan.ts` and `pages/api/has-plan.ts`: keep the contract, back them with the new service.
- `hooks/useHasPlan.ts`, `hooks/useSubscription.ts`, `components/shared/UpgradeGate.tsx`: UI gating, must read the server-resolved entitlement.
- `components/billing/Pricing.tsx`, `WisePaymentCard.tsx`: remove or replace with a license activation UI.
- `.env.example`: `NEXT_PUBLIC_ASSET_REQUIRED_PLAN` and `ASSET_REQUIRED_PLAN` are replaced by a feature-to-tier map (section 5).
- `middleware.ts`: add API-level enforcement for gated routes.
- `__tests__/pages/api/plan-security.spec.ts`: extend, keep the auth and team-membership checks.

## 3. Architecture

```
 Unicis app (SaaS or self-hosted)               LicenseGate (licensegate.soc.unicis.tech)
┌───────────────────────────────┐   HTTPS      ┌──────────────────────────────┐
│ License Service (server only) │ ───────────▶ │ verify(key, scope, deviceId) │
│  - verify / refresh           │ ◀─────────── │ signed response              │
│  - cache + grace window       │              └──────────────────────────────┘
│  - signature validation       │
│  - entitlement resolver       │
└──────────┬────────────────────┘
           │ resolved entitlement {tier, features, exp, status}
           ▼
  API guard (requireFeature) ──▶ route handlers
  /api/check-plan, /api/has-plan ──▶ hooks/UI (display only, never trusted)
```

Principles:

- **Server is the source of truth.** The browser never calls LicenseGate and never decides entitlement. Client hooks only render what the server returns.
- The license key is stored server-side only, encrypted at rest, never logged, never returned to the client (mask to last 4 characters).
- All enforcement happens in API handlers and server-side props, not only in the UI.

## 4. Tiers and entitlements

LicenseGate is the source for the tier. Encode it in the license, using one of these (confirm which the LicenseGate instance supports):

- license **scopes**: `unicis:premium` or `unicis:ultimate`, or
- license **metadata**: `{ "tier": "PREMIUM" | "ULTIMATE", "seats": n, "features": [...] }`.

Resolved entitlement object (internal type):

```ts
type Tier = 'FREE' | 'PREMIUM' | 'ULTIMATE';
type Entitlement = {
  tier: Tier;                  // FREE when unverified
  status: 'verified' | 'grace' | 'invalid' | 'expired' | 'unverified';
  features: string[];          // derived from tier map, never from the client
  seats?: number;
  expiresAt?: string;          // license expiry
  verifiedAt?: string;         // last successful LicenseGate contact
  graceUntil?: string;         // end of tolerated outage
};
```

`FREE` is an internal name for "no license". It is not sold or shown as a plan.

## 5. Feature-to-tier map

A single typed constant in code (for example `lib/licensing/features.ts`), not env vars:

```ts
export const FEATURE_TIER = {
  assetManagement: 'ULTIMATE',   // replaces ASSET_REQUIRED_PLAN=ULTIMATE
  // ...fill in every gated feature with PREMIUM or ULTIMATE
} as const;
```

Product and engineering must agree on this list before implementation. Ordering is `FREE < PREMIUM < ULTIMATE`, and `hasRequiredPlan` compares by that ordering.

## 6. License lifecycle

### 6.1 Activation

1. An admin pastes a key into Settings → License (a new page, instance-admin scoped for self-hosted, team-owner scoped for SaaS).
2. The server calls LicenseGate verify (6.2). On `valid`, it stores the encrypted key plus the entitlement snapshot.
3. On failure, nothing is stored and a generic error is returned. No distinction is made between "unknown key" and "wrong scope" beyond what the admin needs.

### 6.2 Online verification

- Call LicenseGate's verify endpoint with the key, a device/instance identifier, and the requested scope. Confirm the exact path and fields against the LicenseGate API docs. I recall `POST /license/{userId}/{key}/verify`, but this must be checked.
- Device identifier: a stable per-install ID generated at first boot and stored in the DB. For SaaS, use the tenant or team ID.
- Verify on: activation, app boot, then on a schedule (default every 6 hours), plus on demand from the admin "Re-check" button.
- Timeouts: 5 s connect/read, 2 retries with backoff, never block a request on a live LicenseGate call. Requests read the cached entitlement.
- **Validate the response signature** (LicenseGate signs responses; pin its public key in config). Reject unsigned or tampered responses. Enforce TLS and pin the host `licensegate.soc.unicis.tech`.

### 6.3 Offline / air-gapped self-hosted

Offline deployments cannot reach LicenseGate, so they use a **signed license token** issued by our LicenseGate server:

- The customer enters the key in the portal, or we generate it for them. LicenseGate (or a small signing step in front of it) issues a token containing `{ licenseId, tier, features, seats, deviceId, iat, exp }`, signed with a Unicis private key (Ed25519).
- The app embeds only the **public key** and verifies the signature, `deviceId` binding, and `exp` locally.
- Offline tokens have a short-to-medium lifetime (suggest 30 to 90 days) and are re-issued by the customer through a manual file exchange. There is no permanent offline license.
- Open item: confirm whether LicenseGate supports issuing signed offline tokens natively. If not, a thin signing service on our infra is required (see section 12).

### 6.4 Failure handling (fail closed, with a bounded grace)

| Condition                                                | Result                                                      |
|----------------------------------------------------------|-------------------------------------------------------------|
| Verified and not expired                                 | Full tier                                                   |
| LicenseGate unreachable, last verify within grace window | `grace`: keep tier (default 72 h, configurable, SaaS shorter) |
| Grace exhausted                                          | Drop to base features, show admin banner                    |
| Key revoked, expired, wrong device, or invalid           | Drop to base immediately                                    |
| Never verified                                           | Base only                                                   |

Downgrade must **not delete data**. Gated features become read-only or hidden. Never destroy customer data on license loss.

## 7. Enforcement

### 7.1 Server guard

```ts
// lib/licensing/guard.ts
requireFeature(feature: keyof typeof FEATURE_TIER)
// resolves entitlement for the caller's team/instance
// 402/403 with { code: 'LICENSE_REQUIRED', requiredTier } when not met
```

- Apply to every API route and `getServerSideProps` of a gated feature, plus MCP server tools and background jobs/cron that touch gated features.
- Keep the existing auth and team-membership checks first (see `plan-security.spec.ts`). The guard must not leak plan information to users outside the team.

### 7.2 Client

- `useHasPlan` / `UpgradeGate` call `/api/check-plan` and `/api/has-plan` and render accordingly. This is cosmetic only. Do not ship the tier map or any "unlock" logic that works without the server.
- Remove `NEXT_PUBLIC_*` plan flags, which are client-visible and spoofable.

### 7.3 Multi-tenant (SaaS)

- SaaS: one license per team, or one org-level license (decision needed), stored per team.
- Self-hosted: one instance-wide license, applied to all teams.
- Mode is set by a deployment flag, for example `DEPLOYMENT_MODE=saas|selfhosted`.

## 8. Data model (sketch)

```prisma
model License {
  id            String   @id @default(uuid())
  teamId        String?  // null = instance-wide (self-hosted)
  keyEncrypted  String
  keyLast4      String
  tier          String   // PREMIUM | ULTIMATE
  status        String
  seats         Int?
  features      Json?
  expiresAt     DateTime?
  verifiedAt    DateTime?
  graceUntil    DateTime?
  deviceId      String
  source        String   // online | offline-token
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@unique([teamId])
}
```

Add a migration. Migrate or retire the existing `Subscription` rows (section 9).

## 9. Migration plan

1. Ship the License Service behind a flag, defaulting to the legacy `getCurrentPlan` result.
2. Backfill: issue LicenseGate keys for existing paying SaaS teams and self-hosted customers, and map existing plans to PREMIUM or ULTIMATE.
3. Switch the flag. Legacy `Subscription` logic becomes read-only.
4. Remove the Stripe/Wise billing UI and `*_REQUIRED_PLAN` env vars in a follow-up release.
5. Customer communication: self-hosted users must activate a key on upgrade. Define the cutoff date and a one-release grace.

## 10. Security requirements

- Verification responses must be signature-verified. Never trust a bare `{ valid: true }`.
- Key encrypted at rest (use the existing secrets or encryption mechanism). Never logged, never in the client bundle, never in URLs. Mask in UI.
- Rate-limit the activation endpoint (reuse `lib/rate-limit.ts`) and audit-log activation, failure, and downgrade events (reuse `lib/retraced.ts`).
- Admin-only activation. Use RBAC from `lib/permissions.ts`.
- Clock tampering: for offline tokens, persist the highest-seen timestamp and refuse a clock that moves backwards beyond a tolerance.
- Be realistic about self-hosted: source access means enforcement can be patched out. The goal is to make bypass deliberate and contractually prohibited, not impossible. Rely on the license agreement as well.
- Keep LicenseGate admin credentials and the signing private key out of the app repo and CI logs.

## 11. Configuration

| Variable                   | Purpose                                                    |
|----------------------------|------------------------------------------------------------|
| `LICENSEGATE_BASE_URL`       | `https://licensegate.soc.unicis.tech`                        |
| `LICENSEGATE_USER_ID`        | LicenseGate account/user ID used in verify calls (confirm) |
| `LICENSEGATE_PUBLIC_KEY`     | Pinned key for response or token signature verification    |
| `LICENSE_ENCRYPTION_KEY`     | Encrypts stored keys                                       |
| `LICENSE_GRACE_HOURS`        | Outage tolerance (default 72)                              |
| `LICENSE_CHECK_INTERVAL_MIN` | Re-verify interval (default 360)                           |
| `DEPLOYMENT_MODE`            | `saas` or `selfhosted`                                         |

No license secret may be prefixed `NEXT_PUBLIC_`.

## 12. Open questions (need answers before build)

1. Does our LicenseGate instance support scopes, metadata, response signing, and offline token issuance? If not, we need a signing service.
2. SaaS: one license per team or per organization?
3. Final feature-to-tier list (section 5).
4. Seat enforcement: hard limit or soft warning?
5. Offline token lifetime and the re-issue process for air-gapped customers.
6. Grace window per deployment type.
7. Is the LicenseGate login page at `/auth/login` admin-only? Confirm it is not exposed to customers, and that API access is separate from the dashboard.

## 13. Acceptance criteria

- With no license or an invalid one, every PREMIUM/ULTIMATE feature returns `LICENSE_REQUIRED` from the API and is hidden in the UI.
- With a valid PREMIUM key, ULTIMATE-only features stay locked.
- Revoking a key in LicenseGate downgrades the instance after the next check (immediately on manual re-check).
- Blocking outbound access to LicenseGate keeps features on through the grace window, then drops them.
- A tampered or unsigned verification response is rejected.
- An offline token with a bad signature, wrong device, or past expiry is rejected.
- No license key appears in logs, client bundles, or API responses.
- Tests: unit tests for the resolver and tier ordering, API tests for each gated route (401, 403, `LICENSE_REQUIRED`, success), and an extended `plan-security.spec.ts`.