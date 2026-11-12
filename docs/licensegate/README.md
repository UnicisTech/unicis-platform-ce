# LicenseGate documentation

Updated: 2026-11-12. Start here when continuing the licensing work.

## Reading order

| File                                                                    | Purpose                                                                                                                                             |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Questions and answers](licensegate-questions-and-answers.en.md)        | Business decisions, customer confirmations, technical decisions, and deferred questions. Check the status of each answer.                           |
| [Implementation plan](licensegate-implementation-plan.en.md)            | Iteration order, dependencies, checklists, acceptance criteria, and progress.                                                                       |
| [Contract v1](licensegate-contract-v1.en.md)                            | Proposed signed claims, API, verification rules, persistence, configuration, and state transitions shared by Unicis and the modified LicenseGate.   |
| [Issuer handoff](licensegate-issuer-handoff.en.md)                      | Instructions for the agent in the separate LicenseGate repository: Docker/source baseline, signed online API, acceptance, and return deliverables.  |
| [Issuer implementation report](licensegate-implementation-report.en.md) | Copied report from the LicenseGate agent. Its evidence paths refer to that separate checkout; production deployment is still pending.               |
| [Access inventory](licensegate-access-inventory.en.md)                  | Current plan allocation, enforcement points, discrepancies, and work needed across APIs, UI, Fleet, MCP, and workers.                               |
| [Research](licensegate-research.en.md)                                  | Historical API/source findings, signature limitations, licensing terms, and Docker deployment context.                                              |
| [Original customer draft](Licensegate-platform.md)                      | Unmodified historical proposal. Several requirements were superseded during discussion.                                                             |
| [Source index](licensegate-access-inventory.json)                       | Supporting iteration-1 snapshot: file paths, line references, hashes, and coverage counts. Recheck current code before relying on it after changes. |

## How to use these documents

- Follow the latest user instructions. For business scope, the agreed Q&A supersedes conflicting parts of the original draft. Technical proposals do not count as new customer approvals.
- Use the plan for execution order, the contract for the future protocol, and the inventory for code locations. If they conflict, reconcile the specific discrepancy before implementing the affected behavior.
- The research describes checked behavior at its recorded dates; the new contract does not describe an API already deployed. Source-index entries are evidence of a snapshot, not proof of runtime authorization.
- Keep this folder English-only. Update affected documents and iteration progress when completing requested work.

## Current handoff

Iterations 1–4 and the local implementation of iteration 7 are complete. Iteration 5 has a reproducible local Docker baseline; matching it to the deployed SOC service, production database history, and backup/restore remain open. Iteration 6's signed online backend is implemented and verified locally; operator browser acceptance and deployment remain pending. The [issuer report](licensegate-implementation-report.en.md) records that work. Iterations 8–14 have not started. Next: iteration 8, beginning with one complete feature group.

The [management API](../../lib/licensing/management-server.ts) and [settings card](../../components/team/TeamLicenseSettings.tsx) let an actual session team ADMIN inspect, activate/replace, and recheck its license, including on Community. OWNER and synthetic bearer ADMIN access are excluded. The status projection reads one committed row and contains only safe metadata. Other feature/API/UI entry points still await their planned enforcement changes; one release cutover will switch all teams together. No application database migration, production network enablement, or deployment has occurred.

The eight-field model, strict signature verifier, encryption, and refresh worker remain in use. Tier/expiry/masked key are derived from authenticated data; encrypted fields stay out of ordinary Prisma responses. The original stock-API test key is retired from future testing. New cross-repository tests create disposable licenses with typed team/hosting/tier and no native scope/IP/validation-point restrictions. Offline issuance/import and clock enforcement remain iterations 12–13. The source index remains the historical iteration-1 snapshot. Validation and isolated test setup are recorded under [iteration 7](licensegate-implementation-plan.en.md#7-add-team-admin-activation-and-connect-the-real-online-flow) and in the [contract](licensegate-contract-v1.en.md#7-persistence-and-configuration).

The new [runtime](../../lib/licensing/runtime.ts) is lazy and reads entitlements from committed database state on every call; no process-local authorization cache needs invalidation. Online jobs are disabled by default (`LICENSEGATE_ALLOW_NETWORK=false`). Keep this setting until the signed API is deployed and configured. Offline proofs never trigger online refresh. Interval/grace examples in `.env.example` are provisional release inputs, not new customer-approved durations.
