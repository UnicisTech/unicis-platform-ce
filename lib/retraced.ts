import type { Team } from '@/generated/browser';
import { Client } from '@retracedhq/retraced';
import type { CRUD, Event } from '@retracedhq/retraced';
import type { User } from 'next-auth';

import env from './env';
import { getAuditAccess } from '@/lib/audit/access';

export type EventType =
  | 'member.invitation.create'
  | 'member.invitation.delete'
  | 'member.remove'
  | 'member.update'
  | 'sso.connection.create'
  | 'sso.connection.patch'
  | 'sso.connection.delete'
  | 'dsync.connection.create'
  | 'dsync.connection.delete'
  | 'webhook.create'
  | 'webhook.delete'
  | 'webhook.update'
  | 'team.create'
  | 'team.update'
  | 'team.delete';

type Request = {
  action: EventType;
  user: User;
  team: Team;
  crud: CRUD;
  // target: Target;
};

let retracedClient: Client;

const getRetracedClient = () => {
  if (
    !env.teamFeatures.auditLog ||
    !env.retraced.apiKey ||
    !env.retraced.projectId ||
    !env.retraced.url
  ) {
    return;
  }

  if (!retracedClient) {
    retracedClient = new Client({
      endpoint: env.retraced.url,
      apiKey: env.retraced.apiKey,
      projectId: env.retraced.projectId,
    });
  }

  return retracedClient;
};

/** Internal server closure for destructive operations that remove their license.
 * Authorize the underlying business action first; invoke only after it succeeds.
 * A disabled/unreadable audit service must not prevent the base operation.
 */
export const prepareAudit = async (
  request: Request
): Promise<() => Promise<void>> => {
  const { action, user, team, crud } = request;
  try {
    const client = getRetracedClient();
    if (!client || !(await getAuditAccess(team.id)).canRecord)
      return async () => {};
    const group = { id: team.id, name: team.name };
    const actor = { id: user.id, name: user.name || '' };
    let reported = false;
    return async () => {
      if (reported) return;
      reported = true;
      const event: Event = { action, crud, group, actor, created: new Date() };
      try {
        await client.reportEvent(event);
      } catch {
        // Operational logging is independent of paid history; never log the
        // provider error, configuration, credential, or event payload.
        console.error('[Audit] event-delivery-failed', {
          action,
          teamId: group.id,
        });
      }
    };
  } catch {
    console.error('[Audit] event-preparation-failed', {
      action,
      teamId: team.id,
    });
    return async () => {};
  }
};

/** Existing best-effort background delivery; all rejections are handled here. */
export const sendAudit = async (request: Request): Promise<void> => {
  const report = await prepareAudit(request);
  await report();
};

/** Call only after current session membership and audit-read authorization.
 * Historical reads/exports do not require a paid license.
 */
export const getViewerToken = async (groupId: string, actorId: string) => {
  const retracedClient = getRetracedClient();

  if (!retracedClient) {
    return;
  }

  try {
    return await retracedClient.getViewerToken(groupId, actorId, true);
  } catch {
    throw new Error('audit-history-unavailable');
  }
};
