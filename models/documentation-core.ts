import type { Prisma } from '@/generated/client';
import type { Role } from '@/generated/enums';
import { prisma } from '@/lib/prisma';
import env from '@/lib/env';
import { sendEvent } from '@/lib/svix';
import type { AppEvent } from 'types';
import { notificationService } from '@/lib/notifications/notification-service';
import type { NotificationType } from '@/generated/enums';
import { translateDoc } from '@/lib/documentation/messages';
import { appendTaskAuditLogs } from '@/lib/properties';
import { updateTaskPropertiesById } from 'models/properties';
import { purgeTeamSoon } from '@/lib/compliance-portal/cache';
import { logError } from '@/lib/logger';

export class DocumentationError extends Error {
  constructor(
    public code: string,
    public status: number,
    message?: string
  ) {
    super(message ?? code);
  }
}

export type DocActor = {
  userId: string;
  name: string;
  email: string;
  role: Role;
};

export type DocContext = {
  teamId: string;
  teamSlug: string;
  actor: DocActor;
  canUsePaidFeatures?: boolean;
  client?: string;
};

export const actorFromTeamMember = (teamMember: {
  role: Role;
  user: { id: string; name: string; email: string };
}): DocActor => ({
  userId: teamMember.user.id,
  name: teamMember.user.name,
  email: teamMember.user.email,
  role: teamMember.role,
});

export const requireRole = (ctx: DocContext, roles: Role[]) => {
  if (!roles.includes(ctx.actor.role)) {
    throw new DocumentationError('FORBIDDEN', 403);
  }
};

export const isEditor = (role: Role) => role === 'OWNER' || role === 'ADMIN';

export const requireEditor = (ctx: DocContext) => {
  if (!isEditor(ctx.actor.role)) throw new DocumentationError('FORBIDDEN', 403);
};

/** Sharing needs working email (spec 7.5). */
export const isSharingAvailable = () =>
  Boolean(env.resend.apiKey && env.resend.from);

export const documentationUrl = (
  teamSlug: string,
  docId: string,
  tab?: string
) => `/teams/${teamSlug}/documentation/${docId}${tab ? `?tab=${tab}` : ''}`;

// ─── Audit ──────────────────────────────────────────────────────────────

export const recordDocAudit = async (
  ctx: Pick<DocContext, 'teamId' | 'actor' | 'client'>,
  entry: {
    action: string;
    documentationId?: string | null;
    revisionId?: string | null;
    metadata?: Record<string, unknown>;
  },
  tx: Prisma.TransactionClient | typeof prisma = prisma
) => {
  // Any document change may alter the public Compliance Portal policy list
  purgeTeamSoon(ctx.teamId);
  return tx.documentationAuditEvent.create({
    data: {
      teamId: ctx.teamId,
      documentationId: entry.documentationId ?? null,
      revisionId: entry.revisionId ?? null,
      actorId: ctx.actor.userId,
      actorName: ctx.actor.name,
      action: entry.action,
      metadata: {
        ...(entry.metadata ?? {}),
        ...(ctx.client ? { client: ctx.client } : {}),
      } as Prisma.InputJsonValue,
    },
  });
};

export const listDocAudit = (teamId: string, documentationId: string) =>
  prisma.documentationAuditEvent.findMany({
    where: { teamId, documentationId },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

/** Mirror a documentation event onto a task's audit timeline (spec 6). */
export const appendTaskDocAudit = async (
  ctx: Pick<DocContext, 'actor'>,
  taskId: number,
  event: string,
  detail: string
) => {
  try {
    await updateTaskPropertiesById({
      taskId,
      mutate: (properties) =>
        appendTaskAuditLogs(properties, 'task_audit_logs', [
          {
            actor: {
              id: ctx.actor.userId,
              name: ctx.actor.name,
              email: ctx.actor.email,
            } as never,
            date: Date.now(),
            event,
            diff: { field: 'documentation', nextValue: detail },
          },
        ]),
    });
  } catch (error) {
    logError('Failed to append task audit log', error);
  }
};

// ─── Webhooks ───────────────────────────────────────────────────────────

export const emitDocEvent = async (
  teamId: string,
  event: AppEvent,
  payload: Record<string, unknown>
) => {
  try {
    await sendEvent(teamId, event, payload);
  } catch (error) {
    logError(`Failed to send ${event} webhook`, error);
  }
};

// ─── Settings ───────────────────────────────────────────────────────────

export const getDocumentationSettings = async (teamId: string) => {
  const row = await prisma.documentationSettings.findUnique({
    where: { teamId },
  });
  return {
    requireMinorApproval: row?.requireMinorApproval ?? false,
    segregationOfDuties: row?.segregationOfDuties ?? true,
    retentionYears: row?.retentionYears ?? 3,
  };
};

export const updateDocumentationSettings = async (
  ctx: DocContext,
  data: Partial<{
    requireMinorApproval: boolean;
    segregationOfDuties: boolean;
    retentionYears: number;
  }>
) => {
  requireEditor(ctx);
  const row = await prisma.documentationSettings.upsert({
    where: { teamId: ctx.teamId },
    create: { teamId: ctx.teamId, ...data },
    update: data,
  });
  await recordDocAudit(ctx, { action: 'settings.updated', metadata: data });
  return row;
};

// ─── Notifications ──────────────────────────────────────────────────────

export type NotifyRecipient = { id: string; email: string | null };

export const getUsers = async (ids: string[]): Promise<NotifyRecipient[]> =>
  ids.length
    ? prisma.user.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, email: true },
      })
    : [];

/** Everyone in the team who may read published documentation. */
export const getReaderIds = async (
  teamId: string,
  options: { roles?: Role[] } = {}
) =>
  (
    await prisma.teamMember.findMany({
      where: {
        teamId,
        ...(options.roles ? { role: { in: options.roles } } : {}),
      },
      select: { userId: true },
    })
  ).map((m) => m.userId);

/**
 * Notify by role and assignment only, never the actor (spec 11). Text comes
 * from the `documentation` namespace; push carries a generic title only.
 */
export const notifyDoc = async (args: {
  ctx: Pick<DocContext, 'teamId' | 'teamSlug' | 'actor'>;
  type: NotificationType;
  recipientIds: string[];
  event: string; // key under notify.<event>
  vars?: Record<string, string | number>;
  link: string;
  locale?: string;
  dedupeKey?: (recipientId: string) => string;
  deferEmail?: boolean;
  includeActor?: boolean;
}) => {
  const recipientIds = args.recipientIds.filter(
    (id) => args.includeActor || id !== args.ctx.actor.userId
  );
  if (!recipientIds.length) return;
  const users = await getUsers(recipientIds);
  const title = translateDoc(
    args.locale,
    `notify.${args.event}.title`,
    args.vars
  );
  const body = translateDoc(
    args.locale,
    `notify.${args.event}.body`,
    args.vars
  );
  try {
    await notificationService.sendBulk(
      users.map((user) => ({
        type: args.type,
        title,
        body,
        link: args.link,
        recipientId: user.id,
        recipientEmail: user.email,
        teamId: args.ctx.teamId,
        dedupeKey: args.dedupeKey?.(user.id) ?? null,
        deferEmail: args.deferEmail,
        pushTitle: translateDoc(args.locale, 'notify.push-title'),
        pushBody: translateDoc(args.locale, 'notify.push-body'),
        metadata: {
          source: { event: `documentation.${args.event}` },
          ...(args.deferEmail ? { emailPending: true } : {}),
        },
      }))
    );
  } catch (error) {
    logError('Failed to send documentation notifications', error);
  }
};

export const ownerAndApprovers = async (documentationId: string) => {
  const doc = await prisma.documentation.findUnique({
    where: { id: documentationId },
    select: {
      ownerId: true,
      approvers: { select: { userId: true, role: true } },
    },
  });
  const ids = new Set<string>();
  if (doc?.ownerId) ids.add(doc.ownerId);
  doc?.approvers
    .filter((a) => a.role === 'APPROVER')
    .forEach((a) => ids.add(a.userId));
  return [...ids];
};

export const userNames = async (ids: string[]) => {
  const users = ids.length
    ? await prisma.user.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, name: true },
      })
    : [];
  return new Map(users.map((u) => [u.id, u.name]));
};
