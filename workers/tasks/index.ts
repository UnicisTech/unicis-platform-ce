import type { TaskList } from 'graphile-worker';

import {
  documentationAnonymize,
  documentationApprovalDigest,
  documentationReminders,
} from './documentation';
import { fleetRetentionCleanup } from './fleet-retention-cleanup';
import { licenseRefresh, licenseRefreshSchedule } from './license-refresh';
import { taskDueCheck } from './task-due';
import { taskRecurrenceGenerate } from './task-recurrence-generate';

// Policy Hub notices resolve the current team license when dispatched.
// Retention maintenance and base task jobs have their own operational scope.
// Independent Fleet schedules are outside this application's worker.
export const taskList: TaskList = {
  'license-refresh-schedule': licenseRefreshSchedule,
  'license-refresh': licenseRefresh,
  'documentation-anonymize': documentationAnonymize,
  'documentation-approval-digest': documentationApprovalDigest,
  'documentation-reminders': documentationReminders,
  'fleet-retention-cleanup': fleetRetentionCleanup,
  'task-due-check': taskDueCheck,
  'task-recurrence-generate': taskRecurrenceGenerate,
};
