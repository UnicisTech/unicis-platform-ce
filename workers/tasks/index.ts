import type { TaskList } from 'graphile-worker';

import {
  documentationAnonymize,
  documentationApprovalDigest,
  documentationReminders,
} from './documentation';
import { fleetRetentionCleanup } from './fleet-retention-cleanup';
import { taskDueCheck } from './task-due';
import { taskRecurrenceGenerate } from './task-recurrence-generate';

export const taskList: TaskList = {
  'documentation-anonymize': documentationAnonymize,
  'documentation-approval-digest': documentationApprovalDigest,
  'documentation-reminders': documentationReminders,
  'fleet-retention-cleanup': fleetRetentionCleanup,
  'task-due-check': taskDueCheck,
  'task-recurrence-generate': taskRecurrenceGenerate,
};
