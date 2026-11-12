import type { Task, JobHelpers } from 'graphile-worker';
import { z } from 'zod';
import { licenseNetworkAllowed } from '@/lib/licensing/config';
import { getLicenseRuntime } from '@/lib/licensing/runtime';

const spec = (
  teamId: string,
  runAt: Date,
  jobKeyMode: 'replace' | 'preserve_run_at'
) => ({
  queueName: `license:${teamId}`,
  jobKey: `license-refresh:${teamId}`,
  jobKeyMode,
  runAt,
  maxAttempts: 5,
});
type Runtime = Pick<
  ReturnType<typeof getLicenseRuntime>,
  'policy' | 'listOnline' | 'refresh'
>;

export const createLicenseTasks = (
  getRuntime: () => Runtime = getLicenseRuntime,
  enabled: () => boolean = licenseNetworkAllowed,
  now: () => number = Date.now
): { schedule: Task; refresh: Task } => ({
  async schedule(_payload, helpers: JobHelpers) {
    if (!enabled()) return;
    try {
      const runtime = getRuntime();
      let cursor: string | undefined;
      do {
        const rows = await runtime.listOnline(cursor);
        if (!rows.length) break;
        for (const row of rows) {
          const due = Math.max(
            now(),
            row.verifiedAt.getTime() + runtime.policy.checkIntervalMs
          );
          await helpers.addJob(
            'license-refresh',
            { teamId: row.teamId },
            spec(row.teamId, new Date(due), 'preserve_run_at')
          );
        }
        cursor = rows[rows.length - 1].teamId;
        if (rows.length < 100) break;
      } while (true);
    } catch {
      throw new Error('License refresh scheduling failed');
    }
  },
  async refresh(payload, helpers: JobHelpers) {
    if (!enabled()) return;
    const parsed = z
      .object({ teamId: z.string().min(1).max(256) })
      .strict()
      .safeParse(payload);
    if (!parsed.success) throw new Error('Invalid license refresh job');
    try {
      const runtime = getRuntime();
      const result = await runtime.refresh(parsed.data.teamId);
      if (result.kind === 'unavailable')
        helpers.logger.warn('License verification unavailable');
      if (result.kind !== 'skipped' && result.kind !== 'disabled') {
        await helpers.addJob(
          'license-refresh',
          parsed.data,
          spec(
            parsed.data.teamId,
            new Date(now() + runtime.policy.checkIntervalMs),
            'replace'
          )
        );
      }
    } catch {
      throw new Error('License refresh job failed');
    }
  },
});
const tasks = createLicenseTasks();
export const licenseRefreshSchedule = tasks.schedule;
export const licenseRefresh = tasks.refresh;
