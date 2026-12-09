import { prisma } from '@/lib/prisma';
import env from '@/lib/env';
import { MAX_ROSTER_REMINDERS } from '@/lib/documentation/constants';
import { hasPolicyHubLicense } from '@/lib/documentation/license';
import {
  ACKNOWLEDGEABLE_TYPES,
  rolesThatAcknowledge,
} from '@/lib/documentation/access';
import { sendDocEmail } from '@/lib/documentation/email';
import {
  buildNotificationEmail,
  emailService,
} from '@/lib/notifications/email-service';
import { translateDoc } from '@/lib/documentation/messages';
import {
  type DocContext,
  documentationUrl,
  getReaderIds,
  isSharingAvailable,
  notifyDoc,
} from './documentation-core';
import {
  deriveRecipientToken,
  hasValidAcknowledgement,
} from './documentation-share';
import { logError } from '@/lib/logger';

const DAY = 86_400_000;

/** Jobs act as the system: the actor id never matches a recipient. */
export const systemCtx = (teamId: string, teamSlug: string): DocContext => ({
  teamId,
  teamSlug,
  actor: { userId: '', name: 'System', email: '', role: 'OWNER' },
  client: 'worker',
});

const isWeekend = (now: Date) => [0, 6].includes(now.getUTCDay());

// ─── Approval digest: one email per person within 15 minutes ────────────

const licensedTeams = async (teamIds: Iterable<string | null>) => {
  const result = new Set<string>();
  for (const teamId of new Set(teamIds)) {
    if (teamId && (await hasPolicyHubLicense(teamId))) result.add(teamId);
  }
  return result;
};

export const sendApprovalDigests = async () => {
  const where = {
    type: 'DOC_APPROVAL_REQUESTED' as const,
    metadata: { path: ['emailPending'], equals: true },
    teamId: { not: null },
  };
  const teams = await prisma.notification.groupBy({ by: ['teamId'], where });
  const eligible = await licensedTeams(teams.map((row) => row.teamId));
  if (!eligible.size) return { sent: 0 };

  // Paused notifications remain pending. Select the batch from eligible teams
  // so a backlog from a downgraded team cannot starve other recipients.
  const pending = await prisma.notification.findMany({
    where: { ...where, teamId: { in: [...eligible] } },
    include: { recipient: { select: { id: true, email: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 500,
  });
  const byRecipient = new Map<string, typeof pending>();
  for (const n of pending) {
    byRecipient.set(n.recipientId, [
      ...(byRecipient.get(n.recipientId) ?? []),
      n,
    ]);
  }

  let sent = 0;
  for (const [recipientId, queued] of byRecipient) {
    const prefs = await prisma.notificationPreference.findUnique({
      where: { userId: recipientId },
    });
    const stillLicensed = await licensedTeams(
      queued.map((item) => item.teamId)
    );
    const items = queued.filter(
      (item) => item.teamId && stillLicensed.has(item.teamId)
    );
    const first = items[0];
    if (!first) continue;
    const emailAllowed =
      (prefs?.preferences as Record<string, { email?: boolean }> | null)
        ?.DOC_APPROVAL_REQUESTED?.email ?? true;

    if (emailAllowed && first.recipient.email) {
      const count = items.length;
      const title =
        count === 1
          ? first.title
          : translateDoc('en', 'notify.approval-digest.title', { count });
      const body =
        count === 1
          ? first.body
          : translateDoc('en', 'notify.approval-digest.body', { count });
      const { html, text } = buildNotificationEmail({
        title,
        body,
        link: first.link,
      });
      try {
        await emailService.send({
          to: first.recipient.email,
          subject: title,
          html,
          text,
        });
        sent += 1;
      } catch (error) {
        logError('Failed to send approval digest', error);
      }
    }
    for (const n of items) {
      await prisma.notification.update({
        where: { id: n.id },
        data: { metadata: { ...(n.metadata as object), emailPending: false } },
      });
    }
  }
  return { sent };
};

// ─── Approval pending after 3 and 7 days ────────────────────────────────

export const remindPendingApprovals = async (now = new Date()) => {
  const revisions = await prisma.documentationRevision.findMany({
    where: { status: 'IN_REVIEW' },
    include: {
      approvals: { select: { userId: true } },
      documentation: {
        select: {
          id: true,
          teamId: true,
          title: true,
          approvers: true,
          team: { select: { slug: true } },
        },
      },
    },
  });
  let count = 0;
  for (const revision of revisions) {
    const submitted = await prisma.documentationAuditEvent.findFirst({
      where: { revisionId: revision.id, action: 'revision.submitted' },
      orderBy: { createdAt: 'desc' },
    });
    if (!submitted) continue;
    const age = (now.getTime() - submitted.createdAt.getTime()) / DAY;
    const bucket = age >= 7 ? 7 : age >= 3 ? 3 : 0;
    if (!bucket) continue;
    const decided = new Set(revision.approvals.map((a) => a.userId));
    const waiting = revision.documentation.approvers
      .filter((a) => a.role === 'APPROVER' && !decided.has(a.userId))
      .map((a) => a.userId);
    if (
      !waiting.length ||
      !(await hasPolicyHubLicense(revision.documentation.teamId))
    )
      continue;
    await notifyDoc({
      ctx: systemCtx(
        revision.documentation.teamId,
        revision.documentation.team.slug
      ),
      type: 'DOC_APPROVAL_PENDING',
      recipientIds: waiting,
      event: 'approval-pending',
      vars: {
        title: revision.title,
        version: revision.versionNumber,
        days: bucket,
      },
      link: documentationUrl(
        revision.documentation.team.slug,
        revision.documentation.id,
        'approvals'
      ),
      dedupeKey: (id) => `doc-approval-pending:${revision.id}:${id}:${bucket}`,
    });
    count += waiting.length;
  }
  return { reminded: count };
};

// ─── Review due soon (30 and 7 days) and overdue ────────────────────────

export const remindReviewsDue = async (now = new Date()) => {
  const docs = await prisma.documentation.findMany({
    where: { status: 'PUBLISHED', reviewDate: { not: null } },
    include: { approvers: true, team: { select: { slug: true } } },
  });
  let count = 0;
  for (const doc of docs) {
    const days = Math.ceil((doc.reviewDate!.getTime() - now.getTime()) / DAY);
    const bucket =
      days < 0 ? 'overdue' : days <= 7 ? '7' : days <= 30 ? '30' : null;
    if (!bucket) continue;
    const recipients = [
      ...(doc.ownerId ? [doc.ownerId] : []),
      ...doc.approvers
        .filter((a) => a.role === 'APPROVER')
        .map((a) => a.userId),
    ];
    if (!recipients.length || !(await hasPolicyHubLicense(doc.teamId)))
      continue;
    await notifyDoc({
      ctx: systemCtx(doc.teamId, doc.team.slug),
      type: 'DOC_REVIEW_DUE',
      recipientIds: recipients,
      event: bucket === 'overdue' ? 'review-overdue' : 'review-due',
      vars: { title: doc.title, days: Math.max(days, 0) },
      link: documentationUrl(doc.team.slug, doc.id, 'approvals'),
      dedupeKey: (id) =>
        `doc-review-due:${doc.id}:${doc.reviewDate!.toISOString().slice(0, 10)}:${bucket}:${id}`,
    });
    count += recipients.length;
  }
  return { reminded: count };
};

// ─── Share links expiring in 7 days ─────────────────────────────────────

export const remindExpiringShareLinks = async (now = new Date()) => {
  const links = await prisma.documentationShareLink.findMany({
    where: {
      revokedAt: null,
      expiresAt: { gt: now, lte: new Date(now.getTime() + 7 * DAY) },
    },
    include: {
      documentation: {
        select: {
          id: true,
          title: true,
          teamId: true,
          team: { select: { slug: true } },
        },
      },
    },
  });
  let reminded = 0;
  for (const link of links) {
    if (!(await hasPolicyHubLicense(link.documentation.teamId))) continue;
    await notifyDoc({
      ctx: systemCtx(link.documentation.teamId, link.documentation.team.slug),
      type: 'DOC_SHARE_EXPIRING',
      recipientIds: [link.createdById],
      event: 'share-expiring',
      vars: { title: link.documentation.title },
      link: documentationUrl(
        link.documentation.team.slug,
        link.documentation.id,
        'sharing'
      ),
      dedupeKey: (id) => `doc-share-expiring:${link.id}:${id}`,
    });
    reminded += 1;
  }
  return { reminded };
};

// ─── Roster reminders: up to three, 1, 2 and 3 days apart ───────────────

const reminderDue = (
  r: {
    invitedAt: Date | null;
    reminderCount: number;
    lastReminderAt: Date | null;
  },
  now: Date
) => {
  if (!r.invitedAt || r.reminderCount >= MAX_ROSTER_REMINDERS) return false;
  const gapDays = [1, 2, 3][r.reminderCount];
  const since =
    r.reminderCount === 0 ? r.invitedAt : r.lastReminderAt ?? r.invitedAt;
  return now.getTime() - since.getTime() >= gapDays * DAY;
};

export const sendRosterReminders = async (now = new Date()) => {
  // Weekend reminders move to Monday: the job simply skips Saturday and Sunday
  if (isWeekend(now) || !isSharingAvailable()) return { sent: 0 };

  const recipients = await prisma.documentationRecipient.findMany({
    where: {
      invitedAt: { not: null },
      anonymizedAt: null,
      reminderCount: { lt: MAX_ROSTER_REMINDERS },
      shareLink: {
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    },
    include: {
      shareLink: {
        include: {
          documentation: {
            select: {
              id: true,
              title: true,
              status: true,
              language: true,
              team: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  type Item = {
    teamId: string;
    recipientId: string;
    title: string;
    path: string;
    name: string;
    language: string;
    team: string;
  };
  const grouped = new Map<string, Item[]>();
  for (const r of recipients) {
    if (
      !reminderDue(r, now) ||
      r.shareLink.documentation.status !== 'PUBLISHED'
    )
      continue;
    const revision = r.shareLink.revisionId
      ? await prisma.documentationRevision.findUnique({
          where: { id: r.shareLink.revisionId },
        })
      : await prisma.documentationRevision.findFirst({
          where: {
            documentationId: r.shareLink.documentationId,
            status: 'PUBLISHED',
          },
        });
    if (!revision) continue;
    const confirmed = await prisma.documentationAcknowledgement.count({
      where: {
        recipientId: r.id,
        revisionId: revision.id,
        confirmedAt: { not: null },
      },
    });
    if (confirmed) continue;
    const key = `${r.shareLink.teamId}:${r.email}`;
    grouped.set(key, [
      ...(grouped.get(key) ?? []),
      {
        teamId: r.shareLink.teamId,
        recipientId: r.id,
        title: `${revision.title} v${revision.versionNumber}`,
        path: `/d/${deriveRecipientToken(r.id)}`,
        name: r.name,
        language: r.shareLink.documentation.language,
        team: r.shareLink.documentation.team.name,
      },
    ]);
  }

  let sent = 0;
  for (const [key, items] of grouped) {
    const email = key.slice(key.indexOf(':') + 1);
    const first = items[0];
    if (!(await hasPolicyHubLicense(first.teamId))) continue;
    try {
      if (items.length === 1) {
        await sendDocEmail({
          to: email,
          locale: first.language,
          kind: 'reminder',
          vars: {
            name: first.name,
            title: first.title,
            version: '',
            sender: first.team,
          },
          path: first.path,
        });
      } else {
        await sendDocEmail({
          to: email,
          locale: first.language,
          kind: 'reminder-group',
          vars: {
            name: first.name,
            count: items.length,
            sender: first.team,
            items: items
              .map((i) => `${i.title}: ${env.appUrl}${i.path}`)
              .join('  •  '),
          },
          path: '',
        });
      }
      await prisma.documentationRecipient.updateMany({
        where: { id: { in: items.map((i) => i.recipientId) } },
        data: { reminderCount: { increment: 1 }, lastReminderAt: now },
      });
      sent += 1;
    } catch (error) {
      logError('Failed to send roster reminder', error);
    }
  }
  return { sent };
};

// ─── In-app acknowledgement reminders (grouped, days 1, 3 and 6) ────────

export const remindPendingInAppAcknowledgements = async (now = new Date()) => {
  if (isWeekend(now)) return { reminded: 0 };
  const revisions = await prisma.documentationRevision.findMany({
    where: {
      status: 'PUBLISHED',
      kind: 'MAJOR',
      documentation: { type: { in: [...ACKNOWLEDGEABLE_TYPES] } },
      publishedAt: {
        gte: new Date(now.getTime() - 7 * DAY),
        lte: new Date(now.getTime() - DAY),
      },
    },
    include: {
      documentation: {
        select: {
          id: true,
          teamId: true,
          type: true,
          classification: true,
          team: { select: { slug: true } },
        },
      },
    },
  });
  const perUser = new Map<
    string,
    { teamId: string; slug: string; titles: string[]; bucket: number }
  >();
  for (const revision of revisions) {
    const age = (now.getTime() - revision.publishedAt!.getTime()) / DAY;
    const bucket = age >= 6 ? 6 : age >= 3 ? 3 : 1;
    // Only members who may read and acknowledge this document
    const readers = await getReaderIds(revision.documentation.teamId, {
      roles: rolesThatAcknowledge(revision.documentation),
    });
    for (const userId of readers) {
      const ok = await hasValidAcknowledgement({
        documentationId: revision.documentationId,
        userId,
        currentVersionNumber: revision.versionNumber,
      });
      if (ok) continue;
      const key = `${revision.documentation.teamId}:${userId}`;
      const entry = perUser.get(key) ?? {
        teamId: revision.documentation.teamId,
        slug: revision.documentation.team.slug,
        titles: [],
        bucket,
      };
      entry.titles.push(revision.title);
      entry.bucket = Math.min(entry.bucket, bucket);
      perUser.set(key, entry);
    }
  }
  let reminded = 0;
  for (const [key, entry] of perUser) {
    if (!(await hasPolicyHubLicense(entry.teamId))) continue;
    const userId = key.slice(key.indexOf(':') + 1);
    await notifyDoc({
      ctx: systemCtx(entry.teamId, entry.slug),
      type: 'DOC_ACK_PENDING',
      recipientIds: [userId],
      event: 'ack-pending',
      vars: { count: entry.titles.length },
      link: `/teams/${entry.slug}/documentation`,
      dedupeKey: (id) =>
        `doc-ack-pending:${entry.teamId}:${id}:${now.toISOString().slice(0, 10)}`,
    });
    reminded += 1;
  }
  return { reminded };
};
