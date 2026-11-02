# Incident Management — Iteration 2

This iteration adds the reusable creation/editing dialog. It is not yet mounted
on a production page: the incident list and task-detail integration belong to
Iteration 3. Export it from `components/interfaces/incident-management`.

The dialog accepts `open`, `onOpenChange`, `tasks`, optional `selectedTask` and
`prevReport`, `mutateTasks`, and optional `completeCallback`, matching the RM
integration pattern. It resolves the team slug from the router. A selected task
skips the picker; its existing report is used when `prevReport` is omitted.

## Form behavior

Task selection uses the shared searchable TaskPicker and excludes tasks with a
valid incident report. The selected Task supplies the incident name and INC
reference; the dialog does not create a task or duplicate its title/number.

The four steps share one React Hook Form state: incident details; description and
scope; response and remediation; legal and cross-border considerations. Backward
navigation preserves drafts. Creation cannot jump to unvisited steps; editing
allows step navigation after checking the current step. Saving validates the
entire report, including fields on other steps, and focuses the first error.

Validation uses the backend's `incidentReportWriteSchema`, with translated field
messages and an additional check against loaded team reporters. UTC date bounds,
200/2,000-character limits and boolean defaults match Iteration 1. Conditional
details are retained when unchecked. The server remains authoritative for access
and current membership.

A draft resets on closing/reopening or switching the selected task/team, but not
when the parent receives a background revalidation. Selecting a different task
from the picker starts a fresh draft. No task page or navigation entry is added.

## Saving and errors

POST sends only `{ nextReport }`. A pending save disables navigation, fields,
dismissal and duplicate submission. API field errors return to the appropriate
step. Session, permission, missing-task, network and JSON errors retain the draft.
Reporter loading has a retry action; unavailable permissions/reporters block
progression.

Success refreshes the team task list and task detail SWR keys and runs the supplied
callbacks. Cache/callback failures after the successful POST are reported as
refresh failures, not failed writes; they never trigger another POST.

## Accessibility and localization

The dialog uses a fixed header/footer and an independently scrolling body. Form
labels, descriptions and announced errors are linked to their controls. Checkbox
groups use fieldsets/legends; the stepper uses keyboard-accessible buttons and a
compact mobile progress indicator. Shared Combobox/TaskPicker now forward control
attributes and refs, and DialogContent supports disabling its close button during
submission. Existing callers retain their defaults.

English form strings are provided in `locales/en/incident.json`, with success
messages in `common.json`. Translation into the other six locales and page-level
namespace loading remain assigned to Iterations 3–4 before production release.

## Verification

Component tests exercise the real dialog, TaskPicker, Select and Checkbox controls
with mocked team/authentication/API services. They cover creation, editing,
validation and focus, draft retention, API failures, duplicate submission and
cache failures. The shared stepper has regression coverage for interactive and
noninteractive callers.

An isolated Chrome preview uses the real application CSS and synthetic data to
check all steps at 375, 768 and 1280 px in light and dark themes, including expanded
conditional fields, footer visibility, overflow, description links and focus
containment. It does not exercise a deployed application or a real database.
