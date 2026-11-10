export const crontab = `
# Graphile Worker crontab (UTC)
* * * * * license-refresh-schedule ?jobKey=license-refresh-schedule&jobKeyMode=preserve_run_at
*/15 * * * * task-recurrence-generate
0 0 * * * task-due-check
*/15 * * * * fleet-retention-cleanup
`;
