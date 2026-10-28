export const crontab = `
# Graphile Worker crontab (UTC)
*/15 * * * * task-recurrence-generate
0 0 * * * task-due-check
*/15 * * * * fleet-retention-cleanup
*/15 * * * * documentation-approval-digest
0 7 * * * documentation-reminders
30 2 * * * documentation-anonymize
`;
