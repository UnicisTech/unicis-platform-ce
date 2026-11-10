import type { TaskList } from 'graphile-worker';

import { fleetRetentionCleanup } from './fleet-retention-cleanup';
import { licenseRefresh, licenseRefreshSchedule } from './license-refresh';
import { taskDueCheck } from './task-due';
import { taskRecurrenceGenerate } from './task-recurrence-generate';

export const taskList: TaskList = {
  'license-refresh-schedule': licenseRefreshSchedule,
  'license-refresh': licenseRefresh,
  'fleet-retention-cleanup': fleetRetentionCleanup,
  'task-due-check': taskDueCheck,
  'task-recurrence-generate': taskRecurrenceGenerate,
};
