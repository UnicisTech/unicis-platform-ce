import {
  buildNotificationEmail,
  emailService,
} from '@/lib/notifications/email-service';
import { translateDoc } from './messages';

export type DocEmailKind =
  | 'invite'
  | 'reinvite'
  | 'reminder'
  | 'confirm'
  | 'receipt'
  | 'reminder-group';

/**
 * External signers are not platform users: email only, in the document's
 * language. Every message names the sender, document and version (spec 11).
 */
type DocEmailArgs = {
  to: string;
  locale: string | null | undefined;
  kind: DocEmailKind;
  vars: Record<string, string | number>;
  path: string; // relative, token carried in the path
};

const deliverDocEmail = async (args: DocEmailArgs) => {
  const subject = translateDoc(
    args.locale,
    `email.${args.kind}.subject`,
    args.vars
  );
  const body = translateDoc(args.locale, `email.${args.kind}.body`, args.vars);
  const { html, text } = buildNotificationEmail({
    title: subject,
    body,
    link: args.path,
  });
  await emailService.send({ to: args.to, subject, html, text });
};

/**
 * Transport seam: tests replace `send` to capture mail without a provider.
 */
export const docEmailTransport = { send: deliverDocEmail };

export const sendDocEmail = (args: DocEmailArgs) =>
  docEmailTransport.send(args);
