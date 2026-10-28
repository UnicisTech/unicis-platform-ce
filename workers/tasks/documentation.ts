import type { Task } from 'graphile-worker';

import {
  remindExpiringShareLinks,
  remindPendingApprovals,
  remindPendingInAppAcknowledgements,
  remindReviewsDue,
  sendApprovalDigests,
  sendRosterReminders,
} from 'models/documentation-jobs';
import { anonymizeExpiredAcknowledgements } from 'models/documentation-share';

/** Groups approval requests into one email per person (every 15 minutes). */
export const documentationApprovalDigest: Task = async () => {
  await sendApprovalDigests();
};

/** Daily: approval reminders, review due notices, expiring links, ack reminders. */
export const documentationReminders: Task = async () => {
  await remindPendingApprovals();
  await remindReviewsDue();
  await remindExpiringShareLinks();
  await sendRosterReminders();
  await remindPendingInAppAcknowledgements();
};

/** Daily: anonymize acknowledgements past retention (hashes and counts stay). */
export const documentationAnonymize: Task = async () => {
  await anonymizeExpiredAcknowledgements();
};
