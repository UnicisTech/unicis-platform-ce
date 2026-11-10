# LicenseGate documentation

Updated: 2026-11-10. Start here when continuing the licensing work.

## Reading order

| File                                                             | Purpose                                                                                                                                             |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Questions and answers](licensegate-questions-and-answers.en.md) | Business decisions, customer confirmations, technical decisions, and deferred questions. Check the status of each answer.                           |
| [Implementation plan](licensegate-implementation-plan.en.md)     | Iteration order, dependencies, checklists, acceptance criteria, and progress.                                                                       |
| [Contract v1](licensegate-contract-v1.en.md)                     | Proposed signed claims, API, verification rules, persistence, configuration, and state transitions shared by Unicis and the modified LicenseGate.   |
| [Access inventory](licensegate-access-inventory.en.md)           | Current plan allocation, enforcement points, discrepancies, and work needed across APIs, UI, Fleet, MCP, and workers.                               |
| [Research](licensegate-research.en.md)                           | Historical API/source findings, signature limitations, licensing terms, and Docker deployment context.                                              |
| [Original customer draft](Licensegate-platform.md)               | Unmodified historical proposal. Several requirements were superseded during discussion.                                                             |
| [Source index](licensegate-access-inventory.json)                | Supporting iteration-1 snapshot: file paths, line references, hashes, and coverage counts. Recheck current code before relying on it after changes. |

## How to use these documents

- Follow the latest user instructions. For business scope, the agreed Q&A supersedes conflicting parts of the original draft. Technical proposals do not count as new customer approvals.
- Use the plan for execution order, the contract for the future protocol, and the inventory for code locations. If they conflict, reconcile the specific discrepancy before implementing the affected behavior.
- The research describes checked behavior at its recorded dates; the new contract does not describe an API already deployed. Source-index entries are evidence of a snapshot, not proof of runtime authorization.
- Keep this folder English-only. Update affected documents and iteration progress when completing requested work.

## Current handoff

Iterations 1–4 are complete. The [server entry point](../../lib/licensing/server.ts) provides entitlement resolution and strict signed-data verification. [License persistence](../../models/license.ts) adds encrypted team-scoped storage and safe status projections. The additive migration has been tested only on a disposable PostgreSQL database; the application database and deployment have not been changed. The new resolver uses licenses exclusively. Existing API/UI entry points are still awaiting their planned integration; release will use one cutover for all teams. Iteration 4 adds the HTTPS adapter, durable refresh/denial handling, runtime reads, and worker scheduling. Iterations 5–14 have not started. There are no new management endpoints or client enforcement changes in this iteration.

The pure policy accepts internal server state; iteration 3's verifier authenticates JWS proofs before storage and revalidates them on load. The eight-field model stores encrypted keys/proofs, verification state, and one update version; tier/ID/expiry and masked key fields are derived on read. Encrypted fields are omitted from ordinary Prisma responses. The shared offline verification primitive exists, but issuance, file import, and offline clock enforcement remain iterations 12–13. Next.js application code should use the `server-only` entry point; pure policy and Node crypto modules are reusable by workers. Validation passed: 40 Jest suites / 379 tests, 29 PostgreSQL/queue/HTTPS integration tests, type checks, and scoped ESLint. The source index remains the historical iteration-1 snapshot.

The private LicenseGate GitLab repository and current Docker deployment details are still pending. The next planned step is iteration 5: identify the deployed Docker version and prepare the private source baseline with DevOps. Real online integration requires the signed API extension; offline issuance/import require the corresponding LicenseGate changes in iterations 12–13. Storage test setup and key rotation are described in the [contract](licensegate-contract-v1.en.md#7-persistence-and-configuration).

The new [runtime](../../lib/licensing/runtime.ts) is lazy and reads entitlements from committed database state on every call; no process-local authorization cache needs invalidation. Online jobs are disabled by default (`LICENSEGATE_ALLOW_NETWORK=false`). Keep this setting until the signed API is deployed and configured. Offline proofs never trigger online refresh. Interval/grace examples in `.env.example` are provisional release inputs, not new customer-approved durations.
