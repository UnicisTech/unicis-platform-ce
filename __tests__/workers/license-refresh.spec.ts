/** @jest-environment node */
import type { JobHelpers } from 'graphile-worker';
import { NOW } from '../helpers/licensing';
import { createLicenseTasks } from '@/workers/tasks/license-refresh';
import { crontab } from '@/workers/crontab';
import { parseCrontab } from 'graphile-worker';

const runtime = () => ({
  policy: { checkIntervalMs: 3600000, gracePeriodMs: 7200000 },
  listOnline: jest.fn().mockResolvedValue([
    { teamId: 'team-1', verifiedAt: new Date(NOW - 7200000) },
    { teamId: 'team-2', verifiedAt: new Date(NOW) },
  ]),
  refresh: jest.fn().mockResolvedValue({ kind: 'unavailable' }),
  activate: jest.fn(),
  entitlement: jest.fn(),
});
const helper = () => ({
  addJob: jest.fn().mockResolvedValue({}),
  logger: { warn: jest.fn() },
});

it('does no licensing initialization or work while network use is disabled', async () => {
  const get = jest.fn();
  const tasks = createLicenseTasks(get, () => false);
  const helpers = helper();
  await tasks.schedule({}, helpers as unknown as JobHelpers);
  await tasks.refresh({ teamId: 't' }, helpers as unknown as JobHelpers);
  expect(get).not.toHaveBeenCalled();
  expect(helpers.addJob).not.toHaveBeenCalled();
});
it('schedules stale teams immediately and fresh teams at their next check without resetting queued cooldown', async () => {
  const helpers = helper();
  await createLicenseTasks(
    runtime,
    () => true,
    () => NOW
  ).schedule({}, helpers as unknown as JobHelpers);
  expect(helpers.addJob.mock.calls).toEqual([
    [
      'license-refresh',
      { teamId: 'team-1' },
      expect.objectContaining({
        runAt: new Date(NOW),
        jobKeyMode: 'preserve_run_at',
        queueName: 'license:team-1',
      }),
    ],
    [
      'license-refresh',
      { teamId: 'team-2' },
      expect.objectContaining({
        runAt: new Date(NOW + 3600000),
        jobKeyMode: 'preserve_run_at',
      }),
    ],
  ]);
});
it('persists the next attempt after an outage without putting credentials in job data', async () => {
  const helpers = helper();
  const service = runtime();
  await createLicenseTasks(
    () => service,
    () => true,
    () => NOW
  ).refresh({ teamId: 'team-1' }, helpers as unknown as JobHelpers);
  expect(service.refresh).toHaveBeenCalledWith('team-1');
  expect(helpers.addJob).toHaveBeenCalledWith(
    'license-refresh',
    { teamId: 'team-1' },
    expect.objectContaining({
      runAt: new Date(NOW + 3600000),
      jobKeyMode: 'replace',
    })
  );
  expect(helpers.logger.warn).toHaveBeenCalledWith(
    'License verification unavailable'
  );
});
it('does not perpetuate jobs for offline/deleted teams and rejects extra payload data', async () => {
  const service = runtime();
  service.refresh.mockResolvedValue({ kind: 'skipped' });
  const tasks = createLicenseTasks(
    () => service,
    () => true
  );
  const helpers = helper();
  await tasks.refresh({ teamId: 't' }, helpers as unknown as JobHelpers);
  expect(helpers.addJob).not.toHaveBeenCalled();
  await expect(
    tasks.refresh(
      { teamId: 't', licenseKey: 'must-not-enter-jobs' },
      helpers as unknown as JobHelpers
    )
  ).rejects.toThrow('Invalid license refresh job');
});
it('registers a valid shared dispatcher cron', () => {
  expect(() => parseCrontab(crontab)).not.toThrow();
  expect(crontab).toContain('license-refresh-schedule');
});
