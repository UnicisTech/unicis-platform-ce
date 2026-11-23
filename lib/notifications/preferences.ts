import { NotificationType } from '@/generated/enums';

export type ChannelPrefs = {
  inApp: boolean;
  email: boolean;
  push: boolean;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<
  NotificationType,
  ChannelPrefs
> = {
  TASK_DUE: { inApp: true, email: false, push: false },
  TASK_CREATED: { inApp: true, email: false, push: false },
  TASK_UPDATED: { inApp: true, email: false, push: false },
  TASK_COMMENTED: { inApp: true, email: false, push: false },
  TASK_DELETED: { inApp: true, email: false, push: false },
  FILE_UPLOADED: { inApp: true, email: false, push: false },
  COMMENT_REACTED: { inApp: true, email: false, push: false },
  DOC_APPROVAL_REQUESTED: { inApp: true, email: true, push: true },
  DOC_APPROVAL_PENDING: { inApp: true, email: true, push: false },
  DOC_APPROVAL_DECIDED: { inApp: true, email: true, push: false },
  DOC_VALIDATED: { inApp: true, email: true, push: false },
  DOC_MAJOR_PUBLISHED: { inApp: true, email: true, push: false },
  DOC_MINOR_PUBLISHED: { inApp: true, email: false, push: false },
  DOC_REVIEW_DUE: { inApp: true, email: true, push: false },
  DOC_REVIEW_COMPLETED: { inApp: true, email: false, push: false },
  DOC_DEPRECATED: { inApp: true, email: false, push: false },
  DOC_LINKED_TO_TASK: { inApp: false, email: false, push: false },
  DOC_SHARE_EXPIRING: { inApp: true, email: false, push: false },
  DOC_ROSTER_COMPLETED: { inApp: true, email: true, push: false },
  DOC_ACK_CONFIRMED: { inApp: false, email: false, push: false },
  DOC_ACK_PENDING: { inApp: true, email: true, push: false },
};

export const NOTIFICATION_TYPES = [
  { type: NotificationType.TASK_DUE, labelKey: 'notifications.types.task-due' },
  {
    type: NotificationType.TASK_CREATED,
    labelKey: 'notifications.types.task-created',
  },
  {
    type: NotificationType.TASK_UPDATED,
    labelKey: 'notifications.types.task-updated',
  },
  {
    type: NotificationType.TASK_COMMENTED,
    labelKey: 'notifications.types.task-commented',
  },
  {
    type: NotificationType.TASK_DELETED,
    labelKey: 'notifications.types.task-deleted',
  },
  {
    type: NotificationType.FILE_UPLOADED,
    labelKey: 'notifications.types.file-uploaded',
  },
  {
    type: NotificationType.COMMENT_REACTED,
    labelKey: 'notifications.types.comment-reacted',
  },
  {
    type: NotificationType.DOC_APPROVAL_REQUESTED,
    labelKey: 'notifications.types.doc-approval-requested',
  },
  {
    type: NotificationType.DOC_APPROVAL_PENDING,
    labelKey: 'notifications.types.doc-approval-pending',
  },
  {
    type: NotificationType.DOC_APPROVAL_DECIDED,
    labelKey: 'notifications.types.doc-approval-decided',
  },
  {
    type: NotificationType.DOC_VALIDATED,
    labelKey: 'notifications.types.doc-validated',
  },
  {
    type: NotificationType.DOC_MAJOR_PUBLISHED,
    labelKey: 'notifications.types.doc-major-published',
  },
  {
    type: NotificationType.DOC_MINOR_PUBLISHED,
    labelKey: 'notifications.types.doc-minor-published',
  },
  {
    type: NotificationType.DOC_REVIEW_DUE,
    labelKey: 'notifications.types.doc-review-due',
  },
  {
    type: NotificationType.DOC_REVIEW_COMPLETED,
    labelKey: 'notifications.types.doc-review-completed',
  },
  {
    type: NotificationType.DOC_DEPRECATED,
    labelKey: 'notifications.types.doc-deprecated',
  },
  {
    type: NotificationType.DOC_LINKED_TO_TASK,
    labelKey: 'notifications.types.doc-linked-to-task',
  },
  {
    type: NotificationType.DOC_SHARE_EXPIRING,
    labelKey: 'notifications.types.doc-share-expiring',
  },
  {
    type: NotificationType.DOC_ROSTER_COMPLETED,
    labelKey: 'notifications.types.doc-roster-completed',
  },
  {
    type: NotificationType.DOC_ACK_CONFIRMED,
    labelKey: 'notifications.types.doc-ack-confirmed',
  },
  {
    type: NotificationType.DOC_ACK_PENDING,
    labelKey: 'notifications.types.doc-ack-pending',
  },
] as const;
