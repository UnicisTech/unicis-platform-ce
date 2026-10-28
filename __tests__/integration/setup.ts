/**
 * Capture seams for the database-backed Policy Hub suite: email and
 * notifications are recorded instead of sent.
 */
import './env';
import { docEmailTransport } from '@/lib/documentation/email';
import { notificationService } from '@/lib/notifications/notification-service';
import { emailService } from '@/lib/notifications/email-service';

export type CapturedEmail = Parameters<typeof docEmailTransport.send>[0];
export type CapturedNotification = Record<string, any>;

export const emails: CapturedEmail[] = [];
export const notifications: CapturedNotification[] = [];

export const resetCaptures = () => {
  emails.length = 0;
  notifications.length = 0;
};

docEmailTransport.send = async (args) => {
  emails.push(args);
};
// Notification delivery (email, push) is replaced by capture as well
(notificationService as any).sendBulk = async (
  payloads: CapturedNotification[]
) => {
  notifications.push(...payloads);
  return [];
};
(emailService as any).send = async () => undefined;
