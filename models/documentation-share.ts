import { createHmac, randomUUID } from 'crypto';
import type { Prisma } from '@/generated/client';
import { prisma } from '@/lib/prisma';
import env from '@/lib/env';
import { CONFIRM_TOKEN_TTL_HOURS } from '@/lib/documentation/constants';
import {
  ACKNOWLEDGEABLE_TYPES,
  documentVisibilityWhere,
  requiresAcknowledgement,
  rolesThatAcknowledge,
} from '@/lib/documentation/access';
import { buildConsentText, resolveLocale } from '@/lib/documentation/consent';
import { parseRosterCsv, toCsv } from '@/lib/documentation/csv';
import { sendDocEmail } from '@/lib/documentation/email';
import { sha256Hex } from '@/lib/documentation/hash';
import {
  canCreateShareLink,
  canUsePublicVisibility,
} from '@/lib/documentation/lifecycle';
import {
  generateSecureToken,
  hashToken,
  isPlausibleToken,
} from '@/lib/documentation/tokens';
import type {
  AcknowledgementSummary,
  RecipientInfo,
  ShareLinkInfo,
} from 'types/documentation';
import {
  DocumentationError,
  type DocContext,
  documentationUrl,
  emitDocEvent,
  isSharingAvailable,
  notifyDoc,
  recordDocAudit,
  requireEditor,
} from './documentation-core';
import { logError } from '@/lib/logger';

type Tx = Prisma.TransactionClient;

// ─── Acknowledgement validity ───────────────────────────────────────────

/**
 * An acknowledgement stays valid across minor revisions and lapses with the
 * next major revision (spec 5.2, 7.4): it counts when it was given on or
 * after the most recent published MAJOR revision.
 */
export const hasValidAcknowledgement = async (args: {
  documentationId: string;
  currentVersionNumber: number;
  userId?: string;
  email?: string;
}) => {
  if (!args.userId && !args.email) return false;
  const baseline = await prisma.documentationRevision.findFirst({
    where: {
      documentationId: args.documentationId,
      kind: 'MAJOR',
      publishedAt: { not: null },
      versionNumber: { lte: args.currentVersionNumber },
    },
    orderBy: { versionNumber: 'desc' },
    select: { versionNumber: true },
  });
  const count = await prisma.documentationAcknowledgement.count({
    where: {
      confirmedAt: { not: null },
      ...(args.userId ? { userId: args.userId } : { email: args.email }),
      revision: {
        documentationId: args.documentationId,
        versionNumber: {
          gte: baseline?.versionNumber ?? 1,
          lte: args.currentVersionNumber,
        },
      },
    },
  });
  return count > 0;
};

// ─── Share links ────────────────────────────────────────────────────────

const recipientSecret = () =>
  process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || 'unicis-dev-secret';

/** Stable personal tokens: derived, so reminders can re-send the same link. */
export const deriveRecipientToken = (recipientId: string) =>
  createHmac('sha256', recipientSecret())
    .update(`documentation-recipient:${recipientId}`)
    .digest('base64url');

const assertSharing = () => {
  if (!isSharingAvailable()) {
    throw new DocumentationError('SHARING_DISABLED_NO_EMAIL', 409);
  }
};

export const createShareLink = async (
  ctx: DocContext,
  docId: string,
  input: {
    mode: 'OPEN' | 'ROSTER';
    revisionId?: string | null;
    expiresAt?: string | null;
  }
): Promise<ShareLinkInfo> => {
  requireEditor(ctx);
  assertSharing();
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);

  const allowed = canCreateShareLink({
    mode: input.mode,
    classification: doc.classification,
    status: doc.status,
  });
  if (!allowed.ok) throw new DocumentationError(allowed.code, 422);
  // A roster exists to collect acknowledgements, which only some types have
  if (input.mode === 'ROSTER' && !requiresAcknowledgement(doc.type)) {
    throw new DocumentationError('ACKNOWLEDGEMENT_NOT_APPLICABLE', 422);
  }

  if (input.revisionId) {
    const revision = await prisma.documentationRevision.findFirst({
      where: {
        id: input.revisionId,
        documentationId: docId,
        publishedAt: { not: null },
      },
    });
    if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);
  }
  if (input.expiresAt && new Date(input.expiresAt) <= new Date()) {
    throw new DocumentationError('EXPIRY_NOT_FUTURE', 422);
  }

  const token = generateSecureToken();
  const link = await prisma.documentationShareLink.create({
    data: {
      teamId: ctx.teamId,
      documentationId: docId,
      mode: input.mode,
      revisionId: input.revisionId ?? null,
      tokenHash: hashToken(token),
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      createdById: ctx.actor.userId,
    },
  });
  await recordDocAudit(ctx, {
    action: 'share.created',
    documentationId: docId,
    metadata: { shareLinkId: link.id, mode: input.mode },
  });
  return {
    id: link.id,
    mode: link.mode,
    revisionId: link.revisionId,
    expiresAt: link.expiresAt?.toISOString() ?? null,
    revokedAt: null,
    createdAt: link.createdAt.toISOString(),
    createdById: link.createdById,
    recipientCount: 0,
    confirmedCount: 0,
    // Roster links are never used directly: each recipient has a personal link
    url: input.mode === 'OPEN' ? `${env.appUrl}/d/${token}` : undefined,
  };
};

export const revokeShareLink = async (
  ctx: DocContext,
  docId: string,
  shareLinkId: string
) => {
  requireEditor(ctx);
  const result = await prisma.documentationShareLink.updateMany({
    where: {
      id: shareLinkId,
      documentationId: docId,
      teamId: ctx.teamId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0)
    throw new DocumentationError('SHARE_LINK_NOT_FOUND', 404);
  await recordDocAudit(ctx, {
    action: 'share.revoked',
    documentationId: docId,
    metadata: { shareLinkId },
  });
  return { revoked: true };
};

export const listShareLinks = async (
  ctx: DocContext,
  docId: string
): Promise<ShareLinkInfo[]> => {
  requireEditor(ctx);
  const links = await prisma.documentationShareLink.findMany({
    where: { documentationId: docId, teamId: ctx.teamId },
    orderBy: { createdAt: 'desc' },
    include: { recipients: { select: { id: true } } },
  });
  const confirmed = await prisma.documentationAcknowledgement.groupBy({
    by: ['shareLinkId'],
    where: {
      teamId: ctx.teamId,
      shareLinkId: { in: links.map((l) => l.id) },
      confirmedAt: { not: null },
    },
    _count: { _all: true },
  });
  const confirmedBy = new Map(
    confirmed.map((c) => [c.shareLinkId, c._count._all])
  );
  return links.map((l) => ({
    id: l.id,
    mode: l.mode,
    revisionId: l.revisionId,
    expiresAt: l.expiresAt?.toISOString() ?? null,
    revokedAt: l.revokedAt?.toISOString() ?? null,
    createdAt: l.createdAt.toISOString(),
    createdById: l.createdById,
    recipientCount: l.recipients.length,
    confirmedCount: confirmedBy.get(l.id) ?? 0,
  }));
};

// ─── Roster ─────────────────────────────────────────────────────────────

const getRosterLink = async (
  ctx: DocContext,
  docId: string,
  shareLinkId: string
) => {
  const link = await prisma.documentationShareLink.findFirst({
    where: { id: shareLinkId, documentationId: docId, teamId: ctx.teamId },
    include: { recipients: { select: { email: true } } },
  });
  if (!link) throw new DocumentationError('SHARE_LINK_NOT_FOUND', 404);
  if (link.mode !== 'ROSTER')
    throw new DocumentationError('NOT_A_ROSTER_LINK', 422);
  if (link.revokedAt) throw new DocumentationError('SHARE_LINK_REVOKED', 409);
  return link;
};

export const addRecipient = async (
  ctx: DocContext,
  docId: string,
  input: { shareLinkId: string; name: string; email: string }
) => {
  requireEditor(ctx);
  const link = await getRosterLink(ctx, docId, input.shareLinkId);
  const email = input.email.trim().toLowerCase();
  if (link.recipients.some((r) => r.email === email)) {
    throw new DocumentationError('DUPLICATE_RECIPIENT', 409);
  }
  const id = randomUUID();
  const recipient = await prisma.documentationRecipient.create({
    data: {
      id,
      shareLinkId: link.id,
      name: input.name.trim(),
      email,
      tokenHash: hashToken(deriveRecipientToken(id)),
    },
  });
  await recordDocAudit(ctx, {
    action: 'roster.recipient_added',
    documentationId: docId,
    metadata: { shareLinkId: link.id, recipientId: id },
  });
  return recipient;
};

export const importRecipients = async (
  ctx: DocContext,
  docId: string,
  input: { shareLinkId: string; csv: string; commit: boolean }
) => {
  requireEditor(ctx);
  const link = await getRosterLink(ctx, docId, input.shareLinkId);
  const parsed = parseRosterCsv(
    input.csv,
    link.recipients.map((r) => r.email)
  );
  if (!input.commit) return { ...parsed, imported: 0 };

  const rows = parsed.valid.map((row) => {
    const id = randomUUID();
    return {
      id,
      shareLinkId: link.id,
      name: row.name,
      email: row.email,
      tokenHash: hashToken(deriveRecipientToken(id)),
    };
  });
  const created = await prisma.documentationRecipient.createMany({
    data: rows,
    skipDuplicates: true,
  });
  await recordDocAudit(ctx, {
    action: 'roster.imported',
    documentationId: docId,
    metadata: {
      shareLinkId: link.id,
      imported: created.count,
      rejected: parsed.invalid.length,
    },
  });
  return { ...parsed, imported: created.count };
};

export const listRecipients = async (
  ctx: DocContext,
  docId: string,
  shareLinkId: string
): Promise<RecipientInfo[]> => {
  requireEditor(ctx);
  const recipients = await prisma.documentationRecipient.findMany({
    where: {
      shareLinkId,
      shareLink: { documentationId: docId, teamId: ctx.teamId },
    },
    orderBy: { name: 'asc' },
  });
  const acks = await prisma.documentationAcknowledgement.findMany({
    where: {
      shareLinkId,
      recipientId: { in: recipients.map((r) => r.id) },
      confirmedAt: { not: null },
    },
    select: { recipientId: true },
  });
  const confirmed = new Set(acks.map((a) => a.recipientId));
  return recipients.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    invitedAt: r.invitedAt?.toISOString() ?? null,
    reminderCount: r.reminderCount,
    confirmed: confirmed.has(r.id),
  }));
};

export const removeRecipient = async (
  ctx: DocContext,
  docId: string,
  recipientId: string
) => {
  requireEditor(ctx);
  const acks = await prisma.documentationAcknowledgement.count({
    where: { recipientId },
  });
  if (acks > 0) throw new DocumentationError('RECIPIENT_HAS_EVIDENCE', 409);
  const result = await prisma.documentationRecipient.deleteMany({
    where: {
      id: recipientId,
      shareLink: { documentationId: docId, teamId: ctx.teamId },
    },
  });
  if (result.count === 0)
    throw new DocumentationError('RECIPIENT_NOT_FOUND', 404);
  return { removed: true };
};

const currentPublished = (docId: string) =>
  prisma.documentationRevision.findFirst({
    where: { documentationId: docId, status: 'PUBLISHED' },
  });

export const sendInvitations = async (
  ctx: DocContext,
  docId: string,
  shareLinkId: string
) => {
  requireEditor(ctx);
  assertSharing();
  const link = await getRosterLink(ctx, docId, shareLinkId);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
    include: { team: { select: { name: true } } },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  const revision = link.revisionId
    ? await prisma.documentationRevision.findUnique({
        where: { id: link.revisionId },
      })
    : await currentPublished(docId);
  if (!revision) throw new DocumentationError('NOT_PUBLISHED', 409);

  const recipients = await prisma.documentationRecipient.findMany({
    where: { shareLinkId, invitedAt: null },
  });
  let sent = 0;
  for (const r of recipients) {
    try {
      await sendDocEmail({
        to: r.email,
        locale: doc.language,
        kind: 'invite',
        vars: {
          sender: `${ctx.actor.name} (${doc.team.name})`,
          title: revision.title,
          version: revision.versionNumber,
          name: r.name,
        },
        path: `/d/${deriveRecipientToken(r.id)}`,
      });
      await prisma.documentationRecipient.update({
        where: { id: r.id },
        data: { invitedAt: new Date() },
      });
      sent += 1;
    } catch (error) {
      logError('Failed to send roster invitation', error);
    }
  }
  await recordDocAudit(ctx, {
    action: 'roster.invited',
    documentationId: docId,
    metadata: { shareLinkId, sent },
  });
  return { sent, failed: recipients.length - sent };
};

/** Major revision published: re-invite roster recipients who have not confirmed it. */
export const reinviteRosterForRevision = async (
  ctx: DocContext,
  docId: string,
  revisionId: string
) => {
  if (!isSharingAvailable()) return;
  const doc = await prisma.documentation.findUnique({
    where: { id: docId },
    include: { team: { select: { name: true } } },
  });
  const revision = await prisma.documentationRevision.findUnique({
    where: { id: revisionId },
  });
  if (!doc || !revision) return;
  const links = await prisma.documentationShareLink.findMany({
    where: {
      documentationId: docId,
      mode: 'ROSTER',
      revokedAt: null,
      revisionId: null, // only links that follow the latest revision
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: { recipients: { where: { invitedAt: { not: null } } } },
  });
  for (const link of links) {
    for (const r of link.recipients) {
      const confirmed = await prisma.documentationAcknowledgement.count({
        where: { recipientId: r.id, revisionId, confirmedAt: { not: null } },
      });
      if (confirmed) continue;
      try {
        await sendDocEmail({
          to: r.email,
          locale: doc.language,
          kind: 'reinvite',
          vars: {
            sender: `${ctx.actor.name} (${doc.team.name})`,
            title: revision.title,
            version: revision.versionNumber,
            name: r.name,
          },
          path: `/d/${deriveRecipientToken(r.id)}`,
        });
        await prisma.documentationRecipient.update({
          where: { id: r.id },
          data: {
            invitedAt: new Date(),
            reminderCount: 0,
            lastReminderAt: null,
          },
        });
      } catch (error) {
        logError('Failed to re-invite roster recipient', error);
      }
    }
  }
};

// ─── Public resolution (no authentication) ──────────────────────────────

export type PublicDocumentView = {
  kind: 'link' | 'recipient';
  mode: 'OPEN' | 'ROSTER';
  shareLinkId: string;
  recipientId: string | null;
  recipientName: string | null;
  teamId: string;
  teamName: string;
  documentationId: string;
  title: string;
  content: string;
  classification: string;
  version: number;
  revisionId: string;
  language: string;
  contentHash: string;
  attachments: { id: string; filename: string }[];
  alreadyConfirmed: boolean;
  /** Only policies, procedures and processes ask for acknowledgement. */
  acknowledgeable: boolean;
};

/** Returns null for unknown, revoked, expired or non-compliant links (neutral page). */
export const resolvePublicToken = async (
  token: unknown
): Promise<PublicDocumentView | null> => {
  if (!isPlausibleToken(token)) return null;
  const tokenHash = hashToken(token);

  let link = await prisma.documentationShareLink.findUnique({
    where: { tokenHash },
  });
  let recipient: { id: string; name: string; shareLinkId: string } | null =
    null;
  if (!link) {
    const found = await prisma.documentationRecipient.findUnique({
      where: { tokenHash },
      include: { shareLink: true },
    });
    if (!found || found.anonymizedAt) return null;
    link = found.shareLink;
    recipient = {
      id: found.id,
      name: found.name,
      shareLinkId: found.shareLinkId,
    };
  }
  // A roster link's own token is never usable directly
  if (link.mode === 'ROSTER' && !recipient) return null;
  if (link.revokedAt) return null;
  if (link.expiresAt && link.expiresAt <= new Date()) return null;

  const doc = await prisma.documentation.findUnique({
    where: { id: link.documentationId },
    include: { team: { select: { name: true } } },
  });
  if (!doc || doc.status !== 'PUBLISHED') return null;
  const allowed = canCreateShareLink({
    mode: link.mode,
    classification: doc.classification,
    status: doc.status,
  });
  if (!allowed.ok) return null;

  const revision = link.revisionId
    ? await prisma.documentationRevision.findUnique({
        where: { id: link.revisionId },
        include: { attachments: { select: { id: true, filename: true } } },
      })
    : await prisma.documentationRevision.findFirst({
        where: { documentationId: doc.id, status: 'PUBLISHED' },
        include: { attachments: { select: { id: true, filename: true } } },
      });
  if (!revision || !revision.publishedAt) return null;

  const alreadyConfirmed = recipient
    ? (await prisma.documentationAcknowledgement.count({
        where: {
          recipientId: recipient.id,
          revisionId: revision.id,
          confirmedAt: { not: null },
        },
      })) > 0
    : false;

  return {
    kind: recipient ? 'recipient' : 'link',
    mode: link.mode,
    shareLinkId: link.id,
    recipientId: recipient?.id ?? null,
    recipientName: recipient?.name ?? null,
    teamId: doc.teamId,
    teamName: doc.team.name,
    documentationId: doc.id,
    title: revision.title,
    content: revision.content,
    classification: doc.classification,
    version: revision.versionNumber,
    revisionId: revision.id,
    language: doc.language,
    contentHash: revision.contentHash,
    attachments: revision.attachments,
    alreadyConfirmed,
    acknowledgeable: requiresAcknowledgement(doc.type),
  };
};

/** Public stable page by team slug and doc slug (visibility PUBLIC). */
export const getPublicDocumentation = async (
  teamSlug: string,
  docSlug: string
) => {
  const doc = await prisma.documentation.findFirst({
    where: { slug: docSlug, team: { slug: teamSlug }, visibility: 'PUBLIC' },
    include: { team: { select: { name: true } } },
  });
  if (
    !doc ||
    !canUsePublicVisibility({
      status: doc.status,
      classification: doc.classification,
    })
  ) {
    return null;
  }
  const revision = await prisma.documentationRevision.findFirst({
    where: { documentationId: doc.id, status: 'PUBLISHED' },
    include: { attachments: { select: { id: true, filename: true } } },
  });
  if (!revision) return null;
  return {
    teamName: doc.team.name,
    title: revision.title,
    content: revision.content,
    version: revision.versionNumber,
    language: doc.language,
    publishedAt: revision.publishedAt?.toISOString() ?? null,
    attachments: revision.attachments.map((a) => ({
      id: a.id,
      filename: a.filename,
    })),
  };
};

export const getPublicAttachment = async (
  token: string,
  attachmentId: string
) => {
  const view = await resolvePublicToken(token);
  if (!view) return null;
  if (!view.attachments.some((a) => a.id === attachmentId)) return null;
  return prisma.attachment.findUnique({ where: { id: attachmentId } });
};

// ─── Acknowledgement ────────────────────────────────────────────────────

type ClientInfo = { ip?: string | null; userAgent?: string | null };

const receiptVars = (
  ack: { name: string; confirmedAt: Date | null; contentHash: string },
  view: { title: string; version: number; teamName: string }
) => ({
  name: ack.name,
  title: view.title,
  version: view.version,
  sender: view.teamName,
  hash: ack.contentHash,
  time: ack.confirmedAt
    ? ack.confirmedAt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
    : '',
});

/** Step 3-4 of the open-link flow: store a pending ack and email a single-use link. */
export const requestAcknowledgement = async (
  input: {
    token: string;
    name: string;
    email: string;
    locale?: string;
  } & ClientInfo
) => {
  assertSharing();
  const view = await resolvePublicToken(input.token);
  if (!view || view.mode !== 'OPEN' || !view.acknowledgeable) {
    return { accepted: true }; // neutral
  }
  const email = input.email.trim().toLowerCase();

  // Same email + revision already confirmed: respond identically, send nothing
  const existing = await prisma.documentationAcknowledgement.count({
    where: { revisionId: view.revisionId, email, confirmedAt: { not: null } },
  });
  if (existing > 0) return { accepted: true };

  const locale = resolveLocale(input.locale ?? view.language);
  const confirmToken = generateSecureToken();
  await prisma.documentationAcknowledgement.create({
    data: {
      teamId: view.teamId,
      revisionId: view.revisionId,
      shareLinkId: view.shareLinkId,
      source: 'LINK_OPEN',
      name: input.name.trim(),
      email,
      consentText: buildConsentText(locale, view.title, view.version),
      consentLocale: locale,
      contentHash: view.contentHash,
      confirmTokenHash: hashToken(confirmToken),
      confirmExpiresAt: new Date(
        Date.now() + CONFIRM_TOKEN_TTL_HOURS * 3_600_000
      ),
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
  try {
    await sendDocEmail({
      to: email,
      locale,
      kind: 'confirm',
      vars: {
        name: input.name.trim(),
        title: view.title,
        version: view.version,
        sender: view.teamName,
        hours: CONFIRM_TOKEN_TTL_HOURS,
      },
      path: `/d/confirm/${confirmToken}`,
    });
  } catch (error) {
    logError('Failed to send confirmation email', error);
  }
  return { accepted: true };
};

export type ConfirmView =
  | { state: 'invalid' }
  | { state: 'expired' }
  | {
      state: 'pending' | 'confirmed';
      title: string;
      version: number;
      teamName: string;
      language: string;
      name: string;
    };

/** GET side of the confirm page: reads only, never confirms (scanner-safe). */
export const getConfirmView = async (
  confirmToken: unknown
): Promise<ConfirmView> => {
  if (!isPlausibleToken(confirmToken)) return { state: 'invalid' };
  const ack = await prisma.documentationAcknowledgement.findUnique({
    where: { confirmTokenHash: hashToken(confirmToken) },
    include: {
      revision: {
        select: {
          title: true,
          versionNumber: true,
          documentation: {
            select: { language: true, team: { select: { name: true } } },
          },
        },
      },
    },
  });
  if (!ack || ack.anonymizedAt) return { state: 'invalid' };
  const base = {
    title: ack.revision.title,
    version: ack.revision.versionNumber,
    teamName: ack.revision.documentation.team.name,
    language: ack.consentLocale,
    name: ack.name,
  };
  if (ack.confirmedAt) return { state: 'confirmed', ...base };
  if (ack.confirmExpiresAt && ack.confirmExpiresAt <= new Date()) {
    return { state: 'expired' };
  }
  return { state: 'pending', ...base };
};

/** POST side: only an explicit press of Confirm sets confirmedAt. Idempotent. */
export const confirmAcknowledgement = async (
  input: { confirmToken: string } & ClientInfo
): Promise<{ state: 'confirmed' | 'expired' | 'invalid' }> => {
  if (!isPlausibleToken(input.confirmToken)) return { state: 'invalid' };
  const ack = await prisma.documentationAcknowledgement.findUnique({
    where: { confirmTokenHash: hashToken(input.confirmToken) },
    include: {
      revision: {
        select: {
          title: true,
          versionNumber: true,
          contentHash: true,
          documentationId: true,
          documentation: {
            select: {
              ownerId: true,
              language: true,
              team: { select: { name: true, slug: true } },
            },
          },
        },
      },
    },
  });
  if (!ack || ack.anonymizedAt) return { state: 'invalid' };
  if (ack.confirmedAt) return { state: 'confirmed' };
  if (ack.confirmExpiresAt && ack.confirmExpiresAt <= new Date()) {
    return { state: 'expired' };
  }

  const confirmedAt = new Date();
  const claimed = await prisma.documentationAcknowledgement.updateMany({
    where: { id: ack.id, confirmedAt: null },
    data: {
      confirmedAt,
      ip: input.ip ?? ack.ip,
      userAgent: input.userAgent ?? ack.userAgent,
      contentHash: ack.revision.contentHash,
    },
  });
  if (claimed.count === 0) return { state: 'confirmed' };

  await prisma.documentationAuditEvent.create({
    data: {
      teamId: ack.teamId,
      documentationId: ack.revision.documentationId,
      revisionId: ack.revisionId,
      action: 'acknowledgement.confirmed',
      actorName: null,
      metadata: { source: ack.source, acknowledgementId: ack.id },
    },
  });
  await emitDocEvent(ack.teamId, 'documentation.acknowledgement_confirmed', {
    documentationId: ack.revision.documentationId,
    revisionId: ack.revisionId,
    source: ack.source,
  });
  try {
    await sendDocEmail({
      to: ack.email,
      locale: ack.consentLocale,
      kind: 'receipt',
      vars: receiptVars(
        { name: ack.name, confirmedAt, contentHash: ack.revision.contentHash },
        {
          title: ack.revision.title,
          version: ack.revision.versionNumber,
          teamName: ack.revision.documentation.team.name,
        }
      ),
      path: '',
    });
  } catch (error) {
    logError('Failed to send receipt', error);
  }
  await maybeNotifyRosterCompleted(
    ack.shareLinkId,
    ack.teamId,
    ack.revision.documentationId,
    ack.revision.documentation.team.slug,
    ack.revision.documentation.ownerId
  );
  return { state: 'confirmed' };
};

/** Roster: the personal link is the email verification; Confirm records it. */
export const confirmRosterAcknowledgement = async (
  input: { token: string; locale?: string } & ClientInfo
): Promise<{ state: 'confirmed' | 'invalid' }> => {
  const view = await resolvePublicToken(input.token);
  if (
    !view ||
    view.kind !== 'recipient' ||
    !view.recipientId ||
    !view.acknowledgeable
  ) {
    return { state: 'invalid' };
  }
  if (view.alreadyConfirmed) return { state: 'confirmed' };

  const recipient = await prisma.documentationRecipient.findUnique({
    where: { id: view.recipientId },
  });
  if (!recipient) return { state: 'invalid' };
  const locale = resolveLocale(input.locale ?? view.language);
  const confirmedAt = new Date();

  await prisma.documentationAcknowledgement.create({
    data: {
      teamId: view.teamId,
      revisionId: view.revisionId,
      shareLinkId: view.shareLinkId,
      recipientId: recipient.id,
      source: 'LINK_ROSTER',
      name: recipient.name,
      email: recipient.email,
      consentText: buildConsentText(locale, view.title, view.version),
      consentLocale: locale,
      contentHash: view.contentHash,
      confirmedAt,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
  await emitDocEvent(view.teamId, 'documentation.acknowledgement_confirmed', {
    documentationId: view.documentationId,
    revisionId: view.revisionId,
    source: 'LINK_ROSTER',
  });
  try {
    await sendDocEmail({
      to: recipient.email,
      locale,
      kind: 'receipt',
      vars: receiptVars(
        { name: recipient.name, confirmedAt, contentHash: view.contentHash },
        { title: view.title, version: view.version, teamName: view.teamName }
      ),
      path: '',
    });
  } catch (error) {
    logError('Failed to send receipt', error);
  }
  const doc = await prisma.documentation.findUnique({
    where: { id: view.documentationId },
    select: { ownerId: true, team: { select: { slug: true } } },
  });
  await maybeNotifyRosterCompleted(
    view.shareLinkId,
    view.teamId,
    view.documentationId,
    doc?.team.slug ?? '',
    doc?.ownerId ?? null
  );
  return { state: 'confirmed' };
};

const maybeNotifyRosterCompleted = async (
  shareLinkId: string | null,
  teamId: string,
  docId: string,
  teamSlug: string,
  ownerId: string | null
) => {
  if (!shareLinkId || !ownerId) return;
  const link = await prisma.documentationShareLink.findUnique({
    where: { id: shareLinkId },
    include: { recipients: { select: { id: true } } },
  });
  if (!link || link.mode !== 'ROSTER' || link.recipients.length === 0) return;
  const confirmed = await prisma.documentationAcknowledgement.count({
    where: {
      shareLinkId,
      confirmedAt: { not: null },
      recipientId: { not: null },
    },
  });
  if (confirmed < link.recipients.length) return;
  await notifyDoc({
    ctx: {
      teamId,
      teamSlug,
      actor: { userId: '', name: '', email: '', role: 'MEMBER' },
    },
    type: 'DOC_ROSTER_COMPLETED',
    recipientIds: [ownerId],
    event: 'roster-completed',
    vars: { count: confirmed },
    link: documentationUrl(teamSlug, docId, 'acknowledgements'),
    dedupeKey: () => `doc-roster-completed:${shareLinkId}`,
  });
};

/** In-app acknowledgement by a logged-in member (spec 7.9). */
export const acknowledgeInApp = async (
  ctx: DocContext,
  docId: string,
  input: { locale?: string } & ClientInfo
) => {
  // Auditors stay independent: they do not acknowledge, they comment on tasks
  if (ctx.actor.role === 'AUDITOR') {
    throw new DocumentationError('AUDITOR_CANNOT_ACKNOWLEDGE', 403);
  }
  const doc = await prisma.documentation.findFirst({
    where: {
      AND: [
        documentVisibilityWhere({
          teamId: ctx.teamId,
          role: ctx.actor.role,
          userId: ctx.actor.userId,
        }),
        { id: docId, status: 'PUBLISHED' },
      ],
    },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  // Only policies, procedures and processes are acknowledged
  if (!requiresAcknowledgement(doc.type)) {
    throw new DocumentationError('ACKNOWLEDGEMENT_NOT_APPLICABLE', 409);
  }
  const revision = await currentPublished(docId);
  if (!revision) throw new DocumentationError('NOT_PUBLISHED', 409);

  const already = await hasValidAcknowledgement({
    documentationId: docId,
    userId: ctx.actor.userId,
    currentVersionNumber: revision.versionNumber,
  });
  if (already) return { acknowledged: true, created: false };

  const locale = resolveLocale(input.locale ?? doc.language);
  await prisma.documentationAcknowledgement.create({
    data: {
      teamId: ctx.teamId,
      revisionId: revision.id,
      userId: ctx.actor.userId,
      source: 'IN_APP',
      name: ctx.actor.name,
      email: ctx.actor.email,
      consentText: buildConsentText(
        locale,
        revision.title,
        revision.versionNumber
      ),
      consentLocale: locale,
      contentHash: revision.contentHash,
      confirmedAt: new Date(),
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
  await recordDocAudit(ctx, {
    action: 'acknowledgement.in_app',
    documentationId: docId,
    revisionId: revision.id,
  });
  await emitDocEvent(ctx.teamId, 'documentation.acknowledgement_confirmed', {
    documentationId: docId,
    revisionId: revision.id,
    source: 'IN_APP',
  });
  return { acknowledged: true, created: true };
};

// ─── Evidence (Owner, Admin, Auditor) ───────────────────────────────────

const canViewEvidence = (ctx: DocContext) =>
  ctx.actor.role === 'OWNER' ||
  ctx.actor.role === 'ADMIN' ||
  ctx.actor.role === 'AUDITOR';

export type AckFilters = {
  version?: number;
  status?: 'pending' | 'confirmed' | 'expired';
  source?: 'LINK_OPEN' | 'LINK_ROSTER' | 'IN_APP';
  from?: string;
  to?: string;
};

export const listAcknowledgements = async (
  ctx: DocContext,
  docId: string,
  filters: AckFilters = {}
): Promise<AcknowledgementSummary> => {
  if (!canViewEvidence(ctx)) throw new DocumentationError('FORBIDDEN', 403);
  const doc = await prisma.documentation.findFirst({
    where: {
      id: docId,
      ...documentVisibilityWhere({
        teamId: ctx.teamId,
        role: ctx.actor.role,
        userId: ctx.actor.userId,
      }),
    },
    select: { id: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  const now = new Date();
  const where: Prisma.DocumentationAcknowledgementWhereInput = {
    teamId: ctx.teamId,
    revision: {
      documentationId: docId,
      ...(filters.version ? { versionNumber: filters.version } : {}),
    },
    ...(filters.source ? { source: filters.source } : {}),
    ...(filters.status === 'confirmed' ? { confirmedAt: { not: null } } : {}),
    ...(filters.status === 'pending'
      ? {
          confirmedAt: null,
          OR: [{ confirmExpiresAt: null }, { confirmExpiresAt: { gt: now } }],
        }
      : {}),
    ...(filters.status === 'expired'
      ? { confirmedAt: null, confirmExpiresAt: { lte: now } }
      : {}),
    ...(filters.from || filters.to
      ? {
          requestedAt: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          },
        }
      : {}),
  };
  const rows = await prisma.documentationAcknowledgement.findMany({
    where,
    orderBy: { requestedAt: 'desc' },
    take: 1000,
    include: { revision: { select: { versionNumber: true } } },
  });
  const items = rows.map((r) => ({
    id: r.id,
    revisionId: r.revisionId,
    versionNumber: r.revision.versionNumber,
    source: r.source,
    name: r.name,
    email: r.email,
    requestedAt: r.requestedAt.toISOString(),
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
    ip: r.ip,
    contentHash: r.contentHash,
    anonymized: !!r.anonymizedAt,
  }));
  const confirmed = items.filter((i) => i.confirmedAt).length;
  return {
    items,
    total: items.length,
    confirmed,
    pending: items.length - confirmed,
  };
};

export const acknowledgementsToCsv = (summary: AcknowledgementSummary) =>
  toCsv(
    [
      'name',
      'email',
      'version',
      'source',
      'requested_at',
      'confirmed_at',
      'ip',
      'content_hash',
      'anonymized',
    ],
    summary.items.map((i) => [
      i.name,
      i.email,
      i.versionNumber,
      i.source,
      i.requestedAt,
      i.confirmedAt ?? '',
      i.ip ?? '',
      i.contentHash,
      i.anonymized ? 'yes' : 'no',
    ])
  );

export const listMyAcknowledgements = (ctx: DocContext) =>
  prisma.documentationAcknowledgement.findMany({
    where: { teamId: ctx.teamId, userId: ctx.actor.userId },
    orderBy: { requestedAt: 'desc' },
    take: 200,
    select: {
      id: true,
      confirmedAt: true,
      revision: {
        select: { versionNumber: true, title: true, documentationId: true },
      },
    },
  });

/** Published documents the member has not yet acknowledged (dashboard count). */
export const listPendingAcknowledgements = async (
  teamId: string,
  userId: string,
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR'
) => {
  if (role === 'AUDITOR') return [];
  const docs = await prisma.documentation.findMany({
    where: {
      AND: [
        documentVisibilityWhere({ teamId, role, userId }),
        { status: 'PUBLISHED', type: { in: [...ACKNOWLEDGEABLE_TYPES] } },
      ],
    },
    select: { id: true, title: true, version: true },
  });
  const pending: { id: string; title: string; version: number }[] = [];
  for (const doc of docs) {
    const ok = await hasValidAcknowledgement({
      documentationId: doc.id,
      userId,
      currentVersionNumber: doc.version,
    });
    if (!ok) pending.push(doc);
  }
  return pending;
};

// ─── Privacy: anonymization ─────────────────────────────────────────────

const anonymizeWhere = async (
  tx: Tx,
  where: Prisma.DocumentationAcknowledgementWhereInput
) => {
  const rows = await tx.documentationAcknowledgement.findMany({
    where: { ...where, anonymizedAt: null },
    select: { id: true, recipientId: true },
  });
  let count = 0;
  for (const row of rows) {
    await tx.documentationAcknowledgement.update({
      where: { id: row.id },
      data: {
        name: 'Anonymized',
        email: `anonymized-${row.id}@invalid`,
        ip: null,
        userAgent: null,
        confirmTokenHash: null,
        anonymizedAt: new Date(),
      },
    });
    if (row.recipientId) {
      await tx.documentationRecipient.updateMany({
        where: { id: row.recipientId },
        data: {
          name: 'Anonymized',
          email: `anonymized-${row.recipientId}@invalid`,
          anonymizedAt: new Date(),
        },
      });
    }
    count += 1;
  }
  return count;
};

/** Verified erasure request for one person (Owner/Admin only). */
export const anonymizeByEmail = async (ctx: DocContext, email: string) => {
  requireEditor(ctx);
  const count = await prisma.$transaction((tx) =>
    anonymizeWhere(tx, {
      teamId: ctx.teamId,
      email: email.trim().toLowerCase(),
    })
  );
  await recordDocAudit(ctx, {
    action: 'acknowledgements.anonymized',
    metadata: {
      reason: 'erasure_request',
      count,
      emailHash: sha256Hex(email.toLowerCase()),
    },
  });
  return { anonymized: count };
};

/** Retention job: personal fields only; hashes, timestamps and counts stay. */
export const anonymizeExpiredAcknowledgements = async (now = new Date()) => {
  const settings = await prisma.documentationSettings.findMany();
  const years = new Map(settings.map((s) => [s.teamId, s.retentionYears]));
  const archived = await prisma.documentation.findMany({
    where: { status: 'ARCHIVED', archivedAt: { not: null } },
    select: { id: true, teamId: true, archivedAt: true },
  });
  let total = 0;
  for (const doc of archived) {
    const retention = years.get(doc.teamId) ?? 3;
    const cutoff = new Date(doc.archivedAt!);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() + retention);
    if (cutoff > now) continue;
    total += await prisma.$transaction((tx) =>
      anonymizeWhere(tx, { revision: { documentationId: doc.id } })
    );
  }
  return { anonymized: total };
};

// ─── Dashboard (CISO / DPO overview) ────────────────────────────────────

export type DocumentationDashboardStats = {
  total: number;
  published: number;
  inReview: number;
  overdueReviews: number;
  dueSoonReviews: number;
  /** Acknowledgement coverage across published documents; null when the
   * viewer may not see acknowledgement evidence. */
  coverage: { acknowledged: number; expected: number; percent: number } | null;
};

/**
 * Coverage = valid acknowledgements / expected acknowledgements, where every
 * team member except Auditors is expected to acknowledge every published
 * document (valid = given on or after the latest published major revision).
 */
export const getDocumentationDashboardStats = async (
  ctx: DocContext
): Promise<DocumentationDashboardStats> => {
  const isMember = ctx.actor.role === 'MEMBER';
  const visible = documentVisibilityWhere({
    teamId: ctx.teamId,
    role: ctx.actor.role,
    userId: ctx.actor.userId,
  });
  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 86_400_000);

  const [total, published, inReview, overdueReviews, dueSoonReviews] =
    await Promise.all([
      prisma.documentation.count({ where: visible }),
      prisma.documentation.count({
        where: { AND: [visible, { status: 'PUBLISHED' }] },
      }),
      prisma.documentationRevision.count({
        where: { status: 'IN_REVIEW', documentation: visible },
      }),
      prisma.documentation.count({
        where: {
          AND: [visible, { status: 'PUBLISHED', reviewDate: { lt: now } }],
        },
      }),
      prisma.documentation.count({
        where: {
          AND: [
            visible,
            { status: 'PUBLISHED', reviewDate: { gte: now, lte: soon } },
          ],
        },
      }),
    ]);

  let coverage: DocumentationDashboardStats['coverage'] = null;
  if (!isMember) {
    const [members, docs] = await Promise.all([
      prisma.teamMember.findMany({
        where: { teamId: ctx.teamId },
        select: { userId: true, role: true },
      }),
      prisma.documentation.findMany({
        where: {
          teamId: ctx.teamId,
          status: 'PUBLISHED',
          type: { in: [...ACKNOWLEDGEABLE_TYPES] },
        },
        select: { id: true, version: true, type: true, classification: true },
      }),
    ]);
    // Per document: expected = members whose role may read and acknowledge it
    const expectedFor = (doc: (typeof docs)[number]) => {
      const roles = rolesThatAcknowledge(doc);
      return new Set(
        members.filter((m) => roles.includes(m.role)).map((m) => m.userId)
      );
    };
    const expected = docs.reduce((n, d) => n + expectedFor(d).size, 0);
    if (expected > 0) {
      const docIds = docs.map((d) => d.id);
      const [majors, acks] = await Promise.all([
        prisma.documentationRevision.findMany({
          where: {
            documentationId: { in: docIds },
            kind: 'MAJOR',
            publishedAt: { not: null },
          },
          select: { documentationId: true, versionNumber: true },
        }),
        prisma.documentationAcknowledgement.findMany({
          where: {
            teamId: ctx.teamId,
            confirmedAt: { not: null },
            userId: { not: null },
            revision: { documentationId: { in: docIds } },
          },
          select: {
            userId: true,
            revision: {
              select: { documentationId: true, versionNumber: true },
            },
          },
        }),
      ]);
      let acknowledged = 0;
      for (const doc of docs) {
        const eligible = expectedFor(doc);
        const baseline = Math.max(
          1,
          ...majors
            .filter(
              (m) =>
                m.documentationId === doc.id && m.versionNumber <= doc.version
            )
            .map((m) => m.versionNumber)
        );
        const who = new Set(
          acks
            .filter(
              (a) =>
                a.userId &&
                eligible.has(a.userId) &&
                a.revision.documentationId === doc.id &&
                a.revision.versionNumber >= baseline &&
                a.revision.versionNumber <= doc.version
            )
            .map((a) => a.userId as string)
        );
        acknowledged += who.size;
      }
      coverage = {
        acknowledged,
        expected,
        percent: Math.round((acknowledged / expected) * 100),
      };
    }
  }
  return {
    total,
    published,
    inReview,
    overdueReviews,
    dueSoonReviews,
    coverage,
  };
};
