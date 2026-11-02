# Incident Management — Iteration 1

Backend foundation only. The incident dialog, page, badges, navigation, search,
dashboard, exports, translations and MCP tools belong to subsequent iterations.

## Storage and identity

One flat `IncidentReportInterface` is stored at `Task.properties.incident_report`.
Audit entries are stored at `incident_audit_logs`. The name is `Task.title`; the
reference is `INC-${taskNumber}`, scoped to the team. No schema migration or
additional counter is introduced.

## API contract

`POST /api/teams/{slug}/tasks/{taskNumber}/incident` accepts only
`{ nextReport: IncidentReportInterface }` and returns `{ data: { task }, error: null }`.
It creates or fully replaces the report. Client previous state and audit metadata
are rejected. `DELETE` needs no body and returns `{ data: {}, error: null }`.
Read the report and history through the existing task GET endpoint.

Both write operations require team membership and `task:update`: OWNER, ADMIN and
MEMBER can write; AUDITOR can read through `task:read`. API keys inherit the
existing ADMIN actor context. Session and API-key identity remain separate from
the selected reporter.

Invalid parameters or report fields return 400 with field issue paths. A missing
session returns 401, missing membership/permissions 403, missing task 404, and
unsupported methods 405 with `Allow: POST, DELETE`. Unexpected write failures
return a generic 500.

## Validation

Enum values follow `types/incident.ts`. Required text is trimmed and must remain
nonblank. AssetName allows 200 characters; Description, Scope and every optional
description/remediation field allow 2,000. Missing boolean flags default to false;
string/number coercion is rejected. A true legal/cross-border flag requires its
corresponding nonblank description. Unchecking a flag retains supplied text.

Dates are real `YYYY-MM-DD` calendar dates. Detection cannot be later than today
in UTC. Handling is optional and cannot precede detection; future handling dates
are allowed. Empty optional fields are omitted from the normalized report.
ReporterId is a User.id and must belong to the task's team when saving.

Membership is checked using the transaction client. Stored-value parsing does
not depend on today's date or current team membership, so historical reports
remain readable when the clock changes or a reporter leaves.

## Consistency and audit

The shared property mutation helper also supports async transaction-aware
callbacks; existing synchronous callers keep their behavior. An incident write
reads the current report, checks membership, and commits the new report and audit
entries in one Serializable transaction, retrying P2034 conflicts up to three
attempts. Unrelated and unknown JSON keys and existing audit history are retained.

Audit previous values come from the transaction read. Boolean values are stored
as `true`/`false` strings in diffs; cleared optional values use an empty string,
compatible with the shared audit schema. Identical saves and deleting an absent
report add no log. Deletion preserves the task, attachments and history.

Concurrent saves to the same report use last-write-wins without a version token.
Each retry rebuilds diffs from the latest stored state. Matomo create/update
events are emitted only after a successful commit, from the final attempt's event
classification and the validated severity; no free-text incident data is sent.

The new module key requires minimal exhaustive label-map additions in TaskFilters
and GlobalSearch. Full UI integration, including search indexing and INC badge
presentation, remains deferred.
