# Compliance Portal (MVP)

Public, customer-facing posture page at `/compliance/{portalSlug}`. Plan feature
`compliancePortal` (Premium and Ultimate, `lib/subscriptions.ts`). Spec: Compliance
Portal Technical Specification v0.1.

## How it works

`models/compliance-portal.ts` `buildPortalView` is the only projection layer. The public
routes render the `PortalView` DTO and never query module tables directly.

| Section                     | Source                                                               | Rule                                                                                                                                                                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sub-processors              | `Task.properties.rpa_procedure` (+ `tia_procedure` on the same Task) | recipient type `processors` only; name = `recipient` if `datatransfer`, else `recipientdetails`; country only for transfers; unnamed records are hidden and listed to admins as incomplete; TIA exposed as a boolean                                                        |
| Control status              | `Team.properties.csc_statuses_<iso>`                                 | only frameworks selected in the portal **and** activated in CSC; `unknown`/`not-performed` ✗, `not-applicable` N/A, others ✓ (exhaustive switch in `lib/compliance-portal/status.ts`); control reference, title and section are shown for every framework                   |
| Framework assurance         | `CompliancePortalFramework` (admin-set)                              | per selected framework: Certified, Independently audited, Self-assessed or In progress, optional body, scope and validity. No entry means **Self-assessed**. Certified or audited entries past `validUntil` are shown as **Expired** (`lib/compliance-portal/assurance.ts`) |
| Privacy and data processing | `rpa_procedure` step 2 (all RoPA records)                            | **opt-in** (`showPrivacy`, default off). Deduplicated categories of personal data, data subjects, special categories and retention periods only; no purpose, controller, DPO or record is carried over (`lib/compliance-portal/privacy.ts`)                                 |
| Policies                    | PLM `Documentation`                                                  | type POLICY, status PUBLISHED, classification PUBLIC, with a published revision; rendered HTML only. Policies whose scheduled `reviewDate` is overdue are hidden (admins see a note); last review comes from the latest `DocumentationReview`                               |

The DTO is validated with a `.strict()` Zod schema (`lib/compliance-portal/dto.ts`), so a
non-allowlisted key fails instead of leaking.

## Behaviour

- Slug: 12 chars crypto-random base32, unrelated to `Team.slug`. Regeneration moves the old
  slug to `CompliancePortalSlugHistory`; the old URL is a 404 and is never reissued.
- Unknown slug, retired slug, disabled portal and non-entitled plan return the identical 404.
  Entitlement and `enabled` are checked on every request, so a downgrade unpublishes at once.
- Cache: in-memory per `slug:locale`, 300 s TTL. Purged on settings changes, toggle, slug
  regeneration, task/RoPA/TIA/CSC property writes (`models/properties.ts`, `models/task.ts`)
  and any PLM document change (`recordDocAudit`).
- Headers: `noindex, nofollow`, `no-referrer`, `nosniff`, `no-store` (`next.config.js`);
  no Matomo on `/compliance/*`. Per-IP rate limit on public routes.
- Audit events (`CompliancePortalAuditEvent`): enabled, disabled, slug_regenerated,
  settings_updated, exclusion_added, exclusion_removed.
- Exclusions: a sub-processor is hidden by its normalized name key (or a RoPA Task id); a
  policy by its PLM id.

## Routes

Public: `GET /compliance/{slug}`, `GET /compliance/{slug}/policies/{policyId}`,
`GET /api/compliance/{slug}` (`?lang=`). Admin (`/api/teams/{teamSlug}/compliance-portal`):
`GET`/`PUT` settings, `POST toggle`, `POST regenerate-slug`, `GET preview`,
`POST`/`DELETE exclusions`. Read for all roles, change for Owner/Admin
(`compliance_portal` resource in `lib/permissions.ts`). Settings UI:
Settings → Compliance Portal.

## Certificates

A framework saved as **Certified** or **Independently audited** can carry a PDF certificate (`CompliancePortalCertificate`, stored
as bytes in a table of its own so listing frameworks never loads files). PDF only, up to 10 MB;
the extension, the declared type and the `%PDF` signature are all checked
(`lib/compliance-portal/certificate.ts`). Upload, replace, remove and admin download:
`/api/teams/{slug}/compliance-portal/certificate?frameworkKey=` (`POST`, `DELETE`, `GET`; changes
need Owner or Admin). Public download: `GET /api/compliance/{slug}/certificates/{frameworkKey}`.

The public page offers the file only while the framework is **Certified or Independently audited, and not expired**. A
framework that is not selected, has another status, is expired, or has no file gets the same plain 404 as an
unknown portal. Changing the status to anything else hides the file but keeps it; resetting the
framework's status deletes it. The public view carries only the file name and size (never the hash).
Downloads are `attachment`, `nosniff`, `Content-Security-Policy: sandbox`, rate limited per IP and
not tracked in Matomo. Admin actions write the audit events `portal.certificate_uploaded` and
`portal.certificate_removed` and the Matomo events `Portal-Certificate-Uploaded` and
`Portal-Certificate-Removed`.

## Plans and billing

The portal is a **Premium and Ultimate** feature (`teamFeatures.compliancePortal`). Policy Lifecycle
Management, whose published public policies the portal lists, has the same entitlement
(`teamFeatures.policyHub`). Both are named on the Premium card of the billing page
(`billing.plans.premium.applications.4` and `.5` in all 7 locales).

## API and MCP

Not yet available: the admin routes are session-only, are missing from `openapi/openapi.yaml`
and have no MCP tool. The public `GET /api/compliance/{slug}` is also not in the spec.

## Analytics

Admin actions send Matomo events server-side (`lib/matomo/events.ts`, category `Compliance-Portal`):
`Portal-Enabled`, `Portal-Disabled`, `Portal-Link-Regenerated`, `Portal-Assurance-Set` (name = status
enum) and `Portal-Settings-Saved`. Names are enums only. The public `/compliance/*` pages are not
tracked, as visitors are anonymous third parties. Admin page views are tracked automatically by URL.

## Error tracking (GlitchTip)

Unexpected errors are reported with the tag `module=compliance-portal` through
`lib/error-tracking.ts`: admin routes (via `sendDocError`) and the public view and policy lookups
(`resolvePublicPortal`, `getPublicPortalPolicy`). Expected errors (401, 403, 404, 400, 429) are not
reported. Milestones and unexpected errors are also written as structured logs (`logModuleEvent`, attribute `module`), visible under Logs in GlitchTip. The unguessable portal link is replaced by `[slug]` in URLs before sending
(`lib/documentation/scrub.ts`).

## Phone layout

The controls table is `table-fixed` with a `<colgroup>`: Code is `w-20` and Status `w-9` below 640 px (`sm:w-28` and `sm:w-24` above), so the Control title gets the remaining width. The widths sit on the `<col>` elements because the header row is `sr-only` on phones, and `table-fixed` ignores widths on a hidden header.

## Tests

`__tests__/lib/compliance-portal/*` (slug, status mapping, projectors, allowlist, locales),
`__tests__/pages/api/compliance/portal.spec.ts`, `__tests__/lib/plan-gating.spec.ts` (entitlements, billing locales), Playwright `tests/e2e/compliance-portal/public-portal.spec.ts` (public page, language, theme, 375/768/1280 px), and the database suite
`__tests__/integration/compliance-portal.integration.test.ts` (`npm run test:integration`).

## Not in the MVP

Phase 2 (access requests, magic links, NDAs, questionnaires, watermarked downloads), custom
domains, subscriber notifications, visitor analytics, feature-flag rollout, and a
cross-instance cache (the cache is per process; the TTL bounds staleness across replicas).
