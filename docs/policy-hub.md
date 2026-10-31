# Policy Lifecycle Management (PLM)

Policy Lifecycle Management manages controlled documents (policies, procedures, processes, plans, registers, records, reports and templates) with immutable revisions, diff, approvals, periodic review, share links, email-verified and in-app acknowledgements, task linking and export. The module key in code, routes, RBAC and the API is `documentation`; the product name is **Policy Lifecycle Management**, the marketing name is **Policy Lifecycle Management**.

The implementation follows the final specification v3 (`document-hub-final-specification.md`). This page lists where things live and the decisions taken where the specification left room.

## Where things live

| Area                 | Location                                                                                                                                                                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema, migration    | `prisma/schema.prisma`, `prisma/migrations/*_add_policy_hub`                                                                                                                                                                                                                                                                           |
| Operations           | `models/documentation.ts` (documents, links, approvers, controls), `documentation-revision.ts` (revisions, diff, approvals, publish, review), `documentation-share.ts` (share links, roster, acknowledgements, anonymization), `documentation-core.ts` (errors, audit, settings, notifications), `documentation-jobs.ts` (worker jobs) |
| Pure logic           | `lib/documentation/` (hash, tokens, lifecycle state machine, diff, CSV, slugs, review cycles, consent text, export writers, token scrubbing)                                                                                                                                                                                           |
| Types and validation | `types/documentation.ts`, `lib/validation/documentation.ts` (zod, as the rest of Unicis CE)                                                                                                                                                                                                                                            |
| REST API             | `pages/api/teams/[slug]/documentation/**`, `pages/api/teams/[slug]/tasks/[taskNumber]/documentation.ts`, public routes in `pages/api/public/documentation/**`; OpenAPI tag **Document Hub** and **Public**                                                                                                                             |
| UI                   | `components/documentation/`, `components/interfaces/Task/LinkedDocumentsSection.tsx`, `pages/teams/[slug]/documentation/`, `pages/d/`, `pages/policies/`                                                                                                                                                                               |
| Templates            | `constants/documentationTemplates.ts` (the five base templates and nine recommended ones)                                                                                                                                                                                                                                              |
| Translations         | `locales/<locale>/documentation.json` (en, fr, de, es, it, ja, pt)                                                                                                                                                                                                                                                                     |
| Worker               | `workers/tasks/documentation.ts`, cron in `workers/crontab.ts`                                                                                                                                                                                                                                                                         |
| MCP                  | `src/mcp-server/src/tools/documentation.ts`                                                                                                                                                                                                                                                                                            |

## Roles

| Action                                            | Owner       | Admin       | Member      | Auditor | Assigned approver |
| ------------------------------------------------- | ----------- | ----------- | ----------- | ------- | ----------------- |
| Read published revisions, history, diff           | yes         | yes         | yes         | yes     | yes               |
| Read draft, in-review, change-requested revisions | yes         | yes         | no          | yes     | in-flight only    |
| Create, edit, publish, archive                    | yes         | yes         | no          | no      | no                |
| Approve or request changes                        | if assigned | if assigned | if assigned | no      | yes               |
| Share links, roster                               | yes         | yes         | no          | no      | no                |
| View acknowledgements                             | yes         | yes         | no          | yes     | no                |

### Visibility by type and classification

| Document                                                       | Owner | Admin | Auditor | Member          |
| -------------------------------------------------------------- | ----- | ----- | ------- | --------------- |
| Policy, procedure, process and other types: Public or Internal | yes   | yes   | yes     | yes (published) |
| Same, Confidential                                             | yes   | yes   | yes     | no              |
| Same, Restricted                                               | yes   | yes   | no      | no              |
| Report, any classification except Restricted                   | yes   | yes   | yes     | no              |
| Report, Restricted                                             | yes   | yes   | no      | no              |

An assigned approver may open a Confidential document they must review. Restricted documents can only involve Owners and Admins (approvers and auditors included); reclassifying to Restricted removes other assignees. Hidden documents are also left out of search, counts, the PLM task badge, notifications and coverage.

### Acknowledgement

Only **policies, procedures and processes** are acknowledged. Reports, plans, registers, records and templates are not: no banner, no pending count, no coverage, no roster. Open links to them stay read-only. Auditors never acknowledge, and Members are only expected to acknowledge documents they can see.

`documentation` actions: `read`, `create`, `update`, `delete`, `share`, `view_acknowledgements`. Draft visibility and approver rights are enforced in the operations layer on top of RBAC.

## Lifecycle

`DRAFT → IN_REVIEW → VALIDATED → PUBLISHED → DEPRECATED`, plus `CHANGE_REQUESTED`. Document status (`DRAFT`, `PUBLISHED`, `ARCHIVED`) is derived. A document has at most one open revision; saving supersedes the previous open draft. Minor revisions publish without approval unless the team setting requires it; major revisions need every assigned approver and ask for re-acknowledgement. Segregation of duties (default on) stops authors approving their own revision.

## Decisions taken where the specification left room

- **Zod, not Yup**: the repository validates with zod (`lib/zod`, `lib/api-validation.ts`), so `lib/validation/documentation.ts` uses it.
- **Withdraw**: a submission can be withdrawn. The locked revision is deprecated and a new draft is created, so history is never rewritten.
- **Draft attachments**: files attach to the open draft and the draft's content hash is recomputed as files change; it is final at publish. Saving a new revision copies the files forward.
- **Approval tasks** use generic text ("Document approval request (vN)") so a draft title never leaks to roles that cannot read the draft.
- **Decision rights**: Owner and Admin decide only when assigned as approvers, so the quorum stays well defined.
- **Review cycles** create the next review task on completion (quarterly and biannual do not fit `TaskRecurrence`). Changing the cycle reschedules the next review from today.
- **Recipient links** are derived (HMAC of the recipient id with `NEXTAUTH_SECRET`) so reminders can resend the same link while only a hash is stored.
- **Notification locale**: users have no stored locale, so platform notifications render in English; external signer emails use the document language. The `documentation` namespace already carries every notification string in all seven locales.
- **Dashboard**: overdue review tasks already appear as overdue tasks in "Needs Attention"; a pending-acknowledgement row was added for the signed-in member.
- **Consent text and privacy notice** are draft wording and need sign-off by counsel or the founder before release (spec 7.8). The acknowledgement is not an eIDAS qualified signature.
- **OSCRAT data migration** (spec 4.5 / acceptance 33) is not included: the OSCRAT schema and data are not in this repository, so the mapping script could not be written or verified.

## Operating notes

- **Email**: sharing needs `RESEND_API_KEY` and `RESEND_FROM`. Without them sharing is disabled and the UI says why.
- **Worker** (`npm run worker`): `documentation-approval-digest` (every 15 minutes, groups approval emails per person), `documentation-reminders` (daily 07:00 UTC: approval reminders at 3 and 7 days, review notices at 30 and 7 days and overdue, expiring links, roster reminders on weekdays, in-app acknowledgement reminders), `documentation-anonymize` (daily 02:30 UTC).
- **Token pages** (`/d/*`) carry bearer tokens in the path. They are excluded from Matomo, scrubbed from GlitchTip (`lib/documentation/scrub.ts`) and served with `no-referrer`, `no-store` and `noindex`.
- **Webhooks** (Svix): `documentation.revision_published`, `documentation.approval_decided`, `documentation.acknowledgement_confirmed`, `documentation.task_linked`, `documentation.task_unlinked`.
- **Unicis branding**: every export (PDF, Word, OpenDocument, HTML, Markdown) ends with the date and version line, then "Powered by <Unicis Platform logo> | Open-Source GRC for Startups & SMEs. Stop losing deals to the trust gap. Learn more", translated per document language (`branding.*` in `locales/*/documentation.json`, built in `lib/documentation/branding.ts`). The logo links to https://www.unicis.tech/ and Learn more to https://www.unicis.tech/platform/. The logo is embedded: as an image in PDF, Word and OpenDocument, as a data URI in HTML; Markdown has text links only. The same bar is shown at the bottom of the public document page (`/policies/{team}/{doc}`) and the share-link page (`/d/{token}`) through `PublicShell` with `branded`; the confirmation and acknowledgement pages are not branded. It is a footer line, not a watermark.
- **Analytics**: Matomo events in category `Policy-Hub`, sent server-side from the API routes: `Policy-Doc-Created` (name = document type), `Policy-Revision-Submitted`, `Policy-Approval-Decided` (name = APPROVED or REJECTED), `Policy-Revision-Published`, `Policy-Doc-Exported` (name = format), `Policy-Share-Link-Created`, `Policy-Acknowledged` (in-app). Names are enums, never titles. Token pages stay untracked.
- **Error tracking**: unexpected errors in the documentation API routes and the public acknowledge route are reported to GlitchTip with the tag `module=policy-hub` (`lib/error-tracking.ts`). Expected errors are not. Milestones (document created, approval decided, revision published) are also written as structured logs under Logs in GlitchTip. Token URLs are scrubbed as before.
- **Feature flags** from the spec (`documentation.versioning`, `documentation.approval`, `documentation.sharing`) are not wired. The module itself is a **Premium and Ultimate** feature (`teamFeatures.policyHub` in `lib/subscriptions.ts`): on the Community plan every `documentation` API route returns 403, the two pages return 404, and the `documentation` permission is removed from `GET /api/teams/{slug}/permissions`, which hides the sidebar entry, dashboard card, search results and task links. Existing documents are kept. Public share and acknowledgement pages are not plan-checked.

## Tests

| Suite              | Command                                       | Covers                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jest, logic        | `npm test`                                    | hashing, tokens, status machine, visibility, diff, slugs, CSV, review cycles, consent, export, token scrubbing, locale parity and used keys                                                                                                                                                                                                                                   |
| Jest, handlers     | `npm test`                                    | every documentation route: success, validation, role errors, 405, scanner safety, headers, rate limiting                                                                                                                                                                                                                                                                      |
| Database lifecycle | `npm run test:integration`                    | the real lifecycle against PostgreSQL (needs `DATABASE_URL`): revisions, approvals, segregation of duties, visibility by role, archive and delete rules, links, review, share links, open and roster acknowledgement, in-app acknowledgement, anonymization. It runs on the Node test runner through tsx because the Prisma 7 engine is ESM-only and cannot load inside Jest. |
| Playwright         | `npx playwright test tests/e2e/documentation` | create, revise, diff, publish, approve, share, scanner safety, link, export and German locale at 375, 768 and 1280 px. Needs a pre-configured auth state and `TEST_TEAM_SLUG`; set `TEST_APPROVER_NAME` for the approval scenario.                                                                                                                                            |
