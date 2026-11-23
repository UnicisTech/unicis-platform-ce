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

// Current jobs are license control-plane, base task work or explicit retention
// maintenance. None grants paid framework/Fleet execution from a queued tier.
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
