import type { NotificationType } from '@/generated/enums';

export type CreateNotificationPayload = {
  type: NotificationType;
  title: string;
  body: string;
  link?: string | null;
  recipientId: string;
  recipientEmail?: string | null;
  teamId?: string | null;
  metadata?: Record<string, unknown> | null;
  dedupeKey?: string | null;
  /** Generic text for push, so no document content leaves the platform. */
  pushTitle?: string;
  pushBody?: string;
  /** Hold the email so a digest job can group it (e.g. approval requests). */
  deferEmail?: boolean;
};

export type DeliveryAttempt = {
  at: string;
  status: 'sent' | 'failed' | 'skipped';
  error?: string;
};

export type NotificationDeliveryLog = {
  email?: DeliveryAttempt[];
  push?: DeliveryAttempt[];
};
