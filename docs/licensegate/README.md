# LicenseGate documentation

Updated: 2026-11-09. Start here when continuing the licensing work.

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

Iterations 1–2 are complete. The [server entry point](../../lib/licensing/server.ts) now provides entitlement resolution, feature/action decisions, and quota lookup, with LEGACY as the default. Existing API/UI entry points remain on their current behavior; no database migration or deployment has occurred. Iterations 3–14 have not started. The next iteration is additive license persistence and signature verification.

The policy accepts internal server state, not raw API tokens; iteration 2 does not verify signatures or produce trusted licenses. Its pure implementation is reusable by the Node worker; Next.js application code should use the `server-only` entry point. Validation passed: 36 Jest suites / 308 tests, type checks, and scoped ESLint. The source index remains the historical iteration-1 snapshot.

The private LicenseGate GitLab repository and current Docker deployment details are still pending. Platform iterations 3–4 can proceed without that repository. Real online integration requires the signed API extension; offline issuance/import require the corresponding LicenseGate changes in iterations 12–13.
