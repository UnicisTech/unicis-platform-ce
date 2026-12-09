import type { Prisma } from '@/generated/client';
import type {
  DocumentationClassification,
  DocumentationLinkType,
  DocumentationStatus,
  DocumentationType,
  DocumentationVisibility,
} from '@/generated/enums';
import { prisma } from '@/lib/prisma';
import { Prisma as PrismaNs } from '@/generated/client';
import { getTemplate } from '../constants/documentationTemplates';
import {
  MAX_BULK_LINKS,
  OPEN_REVISION_STATUSES,
  PAGE_SIZE,
  type ReviewCycle,
} from '@/lib/documentation/constants';
import { computeContentHash } from '@/lib/documentation/hash';
import { baseSlug, nextAvailableSlug } from '@/lib/documentation/slug';
import {
  canUsePublicVisibility,
  visibleRevisionStatuses,
} from '@/lib/documentation/lifecycle';
import {
  documentVisibilityWhere,
  requiresAcknowledgement,
} from '@/lib/documentation/access';
import { isReviewOverdue } from '@/lib/documentation/review-cycle';
import type {
  DocumentationDetails,
  DocumentationListResponse,
  DocumentationRevisionDetails,
  DocumentationSummary,
  LinkedDocumentInfo,
  LinkedTaskInfo,
} from 'types/documentation';
import {
  DocumentationError,
  type DocContext,
  appendTaskDocAudit,
  documentationUrl,
  emitDocEvent,
  isEditor,
  isSharingAvailable,
  notifyDoc,
  recordDocAudit,
  requireEditor,
  userNames,
} from './documentation-core';

export { DocumentationError } from './documentation-core';

// ─── Shared selects ─────────────────────────────────────────────────────

const revisionSelect = {
  id: true,
  versionNumber: true,
  kind: true,
  status: true,
  title: true,
  content: true,
  contentHash: true,
  changelog: true,
  createdById: true,
  createdAt: true,
  publishedAt: true,
  attachments: {
    select: { id: true, filename: true, url: true, sha256: true },
  },
  approvals: {
    select: {
      userId: true,
      decision: true,
      comment: true,
      decidedAt: true,
    },
    orderBy: { decidedAt: 'asc' as const },
  },
} satisfies Prisma.DocumentationRevisionSelect;

type RevisionRow = Prisma.DocumentationRevisionGetPayload<{
  select: typeof revisionSelect;
}>;

export const toRevisionDetails = (
  row: RevisionRow,
  names: Map<string, string>
): DocumentationRevisionDetails => ({
  id: row.id,
  versionNumber: row.versionNumber,
  kind: row.kind,
  status: row.status,
  title: row.title,
  content: row.content,
  contentHash: row.contentHash,
  changelog: row.changelog,
  createdById: row.createdById,
  createdByName: names.get(row.createdById) ?? null,
  createdAt: row.createdAt.toISOString(),
  publishedAt: row.publishedAt?.toISOString() ?? null,
  attachments: row.attachments,
  approvals: row.approvals.map((a) => ({
    userId: a.userId,
    userName: names.get(a.userId) ?? null,
    decision: a.decision,
    comment: a.comment,
    decidedAt: a.decidedAt.toISOString(),
  })),
});

// ─── Visibility ─────────────────────────────────────────────────────────

/** Visibility by role, type and classification (see lib/documentation/access.ts). */
export const visibleDocumentsWhere = (
  ctx: DocContext
): Prisma.DocumentationWhereInput =>
  documentVisibilityWhere({
    teamId: ctx.teamId,
    role: ctx.actor.role,
    userId: ctx.actor.userId,
  });

const isAssignedApprover = (
  approvers: { userId: string; role: string }[],
  userId: string
) => approvers.some((a) => a.userId === userId && a.role === 'APPROVER');

// ─── Create / read / list ───────────────────────────────────────────────

export const createDocumentation = async (
  ctx: DocContext,
  input: {
    title: string;
    templateKey?: string;
    type?: DocumentationType;
    classification?: DocumentationClassification;
    language?: string;
    content?: string;
    reviewCycle?: ReviewCycle | null;
  }
) => {
  requireEditor(ctx);
  const template = getTemplate(input.templateKey);
  const content = input.content ?? template.body;
  const title = input.title.trim();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await prisma.documentation.findMany({
      where: { teamId: ctx.teamId, slug: { startsWith: baseSlug(title) } },
      select: { slug: true },
    });
    const slug = nextAvailableSlug(
      title,
      existing.map((e) => e.slug)
    );

    try {
      const doc = await prisma.$transaction(async (tx) => {
        const created = await tx.documentation.create({
          data: {
            slug,
            title,
            content,
            type: input.type ?? template.type,
            classification: input.classification ?? template.classification,
            language: input.language ?? 'en',
            reviewCycle:
              input.reviewCycle === undefined
                ? template.reviewCycle
                : input.reviewCycle,
            ownerId: ctx.actor.userId,
            version: 1,
            teamId: ctx.teamId,
            createdBy: ctx.actor.userId,
            updatedBy: ctx.actor.userId,
            revisions: {
              create: {
                versionNumber: 1,
                kind: 'MINOR',
                status: 'DRAFT',
                title,
                content,
                contentHash: computeContentHash({ title, content }),
                changelog: 'Initial draft',
                createdById: ctx.actor.userId,
              },
            },
          },
        });
        await recordDocAudit(
          ctx,
          {
            action: 'document.created',
            documentationId: created.id,
            metadata: { title, template: template.key },
          },
          tx
        );
        return created;
      });
      return doc;
    } catch (error) {
      if (
        error instanceof PrismaNs.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        continue; // slug collision under concurrency: recompute
      }
      throw error;
    }
  }
  throw new DocumentationError('SLUG_CONFLICT', 409);
};

export const listDocumentation = async (
  ctx: DocContext,
  filters: {
    page?: number;
    status?: DocumentationStatus;
    visibility?: DocumentationVisibility;
    type?: DocumentationType;
    classification?: DocumentationClassification;
    ownerId?: string;
    search?: string;
    overdue?: boolean;
  } = {}
): Promise<DocumentationListResponse> => {
  const page = Math.max(1, filters.page ?? 1);
  const where: Prisma.DocumentationWhereInput = {
    AND: [
      visibleDocumentsWhere(ctx),
      {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.visibility ? { visibility: filters.visibility } : {}),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.classification
          ? { classification: filters.classification }
          : {}),
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters.overdue
          ? { status: 'PUBLISHED', reviewDate: { lt: new Date() } }
          : {}),
        ...(filters.search
          ? {
              OR: [
                { title: { contains: filters.search, mode: 'insensitive' } },
                { slug: { contains: filters.search, mode: 'insensitive' } },
                { content: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
    ],
  };

  const [rows, total, overdueCount] = await Promise.all([
    prisma.documentation.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        _count: { select: { linkedTasks: true } },
        revisions: {
          where: { status: { in: OPEN_REVISION_STATUSES } },
          select: { status: true },
          take: 1,
        },
      },
    }),
    prisma.documentation.count({ where }),
    prisma.documentation.count({
      where: {
        AND: [
          visibleDocumentsWhere(ctx),
          { status: 'PUBLISHED', reviewDate: { lt: new Date() } },
        ],
      },
    }),
  ]);

  const names = await userNames(
    rows.map((r) => r.ownerId).filter((id): id is string => !!id)
  );
  const showOpen = isEditor(ctx.actor.role) || ctx.actor.role === 'AUDITOR';

  const items: DocumentationSummary[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    type: r.type,
    classification: r.classification,
    status: r.status,
    visibility: r.visibility,
    version: r.version,
    language: r.language,
    ownerId: r.ownerId,
    ownerName: r.ownerId ? names.get(r.ownerId) ?? null : null,
    reviewDate: r.reviewDate?.toISOString() ?? null,
    reviewCycle: r.reviewCycle,
    reviewOverdue: r.status === 'PUBLISHED' && isReviewOverdue(r.reviewDate),
    linkedTaskCount: r._count.linkedTasks,
    updatedAt: r.updatedAt.toISOString(),
    openRevisionStatus: showOpen ? r.revisions[0]?.status ?? null : null,
  }));

  return { items, total, page, pageSize: PAGE_SIZE, overdueCount };
};

export const getDocumentationCounts = async (ctx: DocContext) => {
  const where = visibleDocumentsWhere(ctx);
  const [total, overdue] = await Promise.all([
    prisma.documentation.count({ where }),
    prisma.documentation.count({
      where: {
        AND: [where, { status: 'PUBLISHED', reviewDate: { lt: new Date() } }],
      },
    }),
  ]);
  return { total, overdue };
};

/** Loads a document the actor may see, by id or slug. */
export const findVisibleDocument = async (
  ctx: DocContext,
  idOrSlug: string
) => {
  const doc = await prisma.documentation.findFirst({
    where: {
      AND: [
        visibleDocumentsWhere(ctx),
        { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      ],
    },
    include: { approvers: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  return doc;
};

export const getDocumentation = async (
  ctx: DocContext,
  idOrSlug: string
): Promise<DocumentationDetails> => {
  const doc = await findVisibleDocument(ctx, idOrSlug);
  const assigned = isAssignedApprover(doc.approvers, ctx.actor.userId);
  const visible = visibleRevisionStatuses(ctx.actor.role, assigned);

  const revisionRows = await prisma.documentationRevision.findMany({
    where: {
      documentationId: doc.id,
      status: {
        in:
          visible === 'ALL'
            ? [
                'DRAFT',
                'IN_REVIEW',
                'CHANGE_REQUESTED',
                'VALIDATED',
                'PUBLISHED',
                'DEPRECATED',
              ]
            : visible,
      },
      OR: [{ status: { in: ['PUBLISHED', ...OPEN_REVISION_STATUSES] } }],
    },
    select: revisionSelect,
    orderBy: { versionNumber: 'desc' },
  });

  const ids = [
    doc.ownerId,
    ...doc.approvers.map((a) => a.userId),
    ...revisionRows.flatMap((r) => [
      r.createdById,
      ...r.approvals.map((a) => a.userId),
    ]),
  ].filter((id): id is string => !!id);
  const names = await userNames(ids);
  const emails = doc.approvers.length
    ? await prisma.user.findMany({
        where: { id: { in: doc.approvers.map((a) => a.userId) } },
        select: { id: true, email: true },
      })
    : [];
  const emailById = new Map(emails.map((e) => [e.id, e.email]));

  const published = revisionRows.find((r) => r.status === 'PUBLISHED');
  const open = revisionRows.find((r) =>
    (OPEN_REVISION_STATUSES as string[]).includes(r.status)
  );

  const { hasValidAcknowledgement } = await import('./documentation-share');
  const hasAcknowledgedCurrent = published
    ? await hasValidAcknowledgement({
        documentationId: doc.id,
        userId: ctx.actor.userId,
        currentVersionNumber: published.versionNumber,
      })
    : false;

  const editor = isEditor(ctx.actor.role);
  const canUsePaidFeatures = ctx.canUsePaidFeatures !== false;

  return {
    id: doc.id,
    slug: doc.slug,
    title: doc.title,
    type: doc.type,
    classification: doc.classification,
    status: doc.status,
    visibility: doc.visibility,
    language: doc.language,
    version: doc.version,
    ownerId: doc.ownerId,
    ownerName: doc.ownerId ? names.get(doc.ownerId) ?? null : null,
    reviewDate: doc.reviewDate?.toISOString() ?? null,
    reviewCycle: doc.reviewCycle,
    reviewOverdue:
      doc.status === 'PUBLISHED' && isReviewOverdue(doc.reviewDate),
    notifyOnMinor: doc.notifyOnMinor,
    noticeAudience: doc.noticeAudience,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    currentRevision: toDetailsOrNull(
      editor || assigned ? open ?? published : published,
      names
    ),
    publishedRevision: toDetailsOrNull(published, names),
    openRevision: toDetailsOrNull(open, names),
    approvers: doc.approvers.map((a) => ({
      userId: a.userId,
      name: names.get(a.userId) ?? null,
      email: emailById.get(a.userId) ?? null,
      role: a.role,
    })),
    viewer: {
      userId: ctx.actor.userId,
      role: ctx.actor.role,
      canUsePaidFeatures,
      canEdit: canUsePaidFeatures && editor && doc.status !== 'ARCHIVED',
      canShare: canUsePaidFeatures && editor,
      canViewSharing: editor,
      canViewAcknowledgements: editor || ctx.actor.role === 'AUDITOR',
      canAcknowledge:
        canUsePaidFeatures &&
        ctx.actor.role !== 'AUDITOR' &&
        requiresAcknowledgement(doc.type),
      acknowledgementApplies: requiresAcknowledgement(doc.type),
      isAssignedApprover: assigned,
      hasAcknowledgedCurrent,
      sharingEnabled: isSharingAvailable(),
    },
  };
};

const toDetailsOrNull = (
  row: RevisionRow | undefined,
  names: Map<string, string>
) => (row ? toRevisionDetails(row, names) : null);

// ─── Update metadata ────────────────────────────────────────────────────

export const updateDocumentation = async (
  ctx: DocContext,
  docId: string,
  patch: {
    type?: DocumentationType;
    classification?: DocumentationClassification;
    language?: string;
    visibility?: DocumentationVisibility;
    ownerId?: string | null;
    reviewCycle?: ReviewCycle | null;
    reviewDate?: string | null;
    notifyOnMinor?: boolean;
    noticeAudience?: 'ALL' | 'ASSIGNEES';
  }
) => {
  requireEditor(ctx);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  if (doc.status === 'ARCHIVED') {
    throw new DocumentationError('DOCUMENT_ARCHIVED', 409);
  }

  const classification = patch.classification ?? doc.classification;
  let visibility = patch.visibility ?? doc.visibility;

  if (patch.ownerId) {
    const member = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: ctx.teamId, userId: patch.ownerId } },
    });
    if (!member) throw new DocumentationError('OWNER_NOT_MEMBER', 422);
  }
  if (patch.reviewDate && new Date(patch.reviewDate) <= new Date()) {
    throw new DocumentationError('REVIEW_DATE_NOT_FUTURE', 422);
  }
  // Only an explicit request for PUBLIC is validated; an existing PUBLIC page
  // is switched off below when the document is reclassified.
  if (
    patch.visibility === 'PUBLIC' &&
    !canUsePublicVisibility({ status: doc.status, classification })
  ) {
    throw new DocumentationError('PUBLIC_REQUIRES_PUBLISHED_PUBLIC', 422);
  }
  // Reclassifying away from Public switches public visibility off (spec 7.1)
  if (classification !== 'PUBLIC') visibility = 'PRIVATE';

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.documentation.update({
      where: { id: docId },
      data: {
        ...(patch.type ? { type: patch.type } : {}),
        classification,
        visibility,
        ...(patch.language ? { language: patch.language } : {}),
        ...(patch.ownerId !== undefined ? { ownerId: patch.ownerId } : {}),
        ...(patch.reviewCycle !== undefined
          ? { reviewCycle: patch.reviewCycle }
          : {}),
        ...(patch.reviewDate !== undefined
          ? { reviewDate: patch.reviewDate ? new Date(patch.reviewDate) : null }
          : {}),
        ...(patch.notifyOnMinor !== undefined
          ? { notifyOnMinor: patch.notifyOnMinor }
          : {}),
        ...(patch.noticeAudience
          ? { noticeAudience: patch.noticeAudience }
          : {}),
        updatedBy: ctx.actor.userId,
      },
    });

    if (classification !== doc.classification) {
      if (classification === 'RESTRICTED') {
        // Only Owner and Admin may keep a role on a Restricted document
        const keep = await tx.teamMember.findMany({
          where: { teamId: ctx.teamId, role: { in: ['OWNER', 'ADMIN'] } },
          select: { userId: true },
        });
        await tx.documentationApprover.deleteMany({
          where: {
            documentationId: docId,
            userId: { notIn: keep.map((m) => m.userId) },
          },
        });
      }
      // Revoke links that no longer comply with the new classification
      const revokeAll = classification === 'RESTRICTED';
      const revokeOpen = classification === 'CONFIDENTIAL' || revokeAll;
      if (revokeOpen) {
        await tx.documentationShareLink.updateMany({
          where: {
            documentationId: docId,
            revokedAt: null,
            ...(revokeAll ? {} : { mode: 'OPEN' }),
          },
          data: { revokedAt: new Date() },
        });
      }
    }
    await recordDocAudit(
      ctx,
      {
        action: 'document.updated',
        documentationId: docId,
        metadata: { ...patch },
      },
      tx
    );
    return row;
  });
  return updated;
};

// ─── Archive / delete ───────────────────────────────────────────────────

export const archiveDocumentation = async (ctx: DocContext, docId: string) => {
  requireEditor(ctx);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
    include: { linkedTasks: { select: { taskId: true } } },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  if (doc.status === 'ARCHIVED') return doc;

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    await tx.documentationRevision.updateMany({
      where: {
        documentationId: docId,
        status: { in: ['PUBLISHED', ...OPEN_REVISION_STATUSES] },
      },
      data: { status: 'DEPRECATED' },
    });
    await tx.documentationShareLink.updateMany({
      where: { documentationId: docId, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.documentationTask.deleteMany({
      where: {
        documentationId: docId,
        linkType: { in: ['APPROVAL', 'REVIEW'] },
      },
    });
    const row = await tx.documentation.update({
      where: { id: docId },
      data: {
        status: 'ARCHIVED',
        visibility: 'PRIVATE',
        archivedAt: now,
        updatedBy: ctx.actor.userId,
      },
    });
    await recordDocAudit(
      ctx,
      { action: 'document.archived', documentationId: docId },
      tx
    );
    return row;
  });

  const taskIds = doc.linkedTasks.map((l) => l.taskId);
  const assignees = taskIds.length
    ? await prisma.task.findMany({
        where: { id: { in: taskIds } },
        select: { authorId: true },
      })
    : [];
  await notifyDoc({
    ctx,
    type: 'DOC_DEPRECATED',
    recipientIds: [
      ...(doc.ownerId ? [doc.ownerId] : []),
      ...assignees.map((a) => a.authorId),
    ],
    event: 'archived',
    vars: { title: doc.title },
    link: documentationUrl(ctx.teamSlug, docId),
  });
  return result;
};

export const deleteDocumentation = async (ctx: DocContext, docId: string) => {
  requireEditor(ctx);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
    select: { id: true, title: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);

  const [published, acks, systemLinks, approvals, reviews] = await Promise.all([
    prisma.documentationRevision.count({
      where: { documentationId: docId, publishedAt: { not: null } },
    }),
    prisma.documentationAcknowledgement.count({
      where: { revision: { documentationId: docId } },
    }),
    prisma.documentationTask.count({
      where: {
        documentationId: docId,
        linkType: { in: ['APPROVAL', 'REVIEW'] },
      },
    }),
    prisma.documentationApproval.count({
      where: { revision: { documentationId: docId } },
    }),
    prisma.documentationReview.count({ where: { documentationId: docId } }),
  ]);
  if (published || acks || systemLinks || approvals || reviews) {
    throw new DocumentationError('DELETE_NOT_ALLOWED_ARCHIVE_INSTEAD', 409);
  }

  // The audit event is written first, so evidence of the deletion survives.
  await recordDocAudit(ctx, {
    action: 'document.deleted',
    documentationId: docId,
    metadata: { title: doc.title },
  });
  await prisma.documentation.delete({ where: { id: docId } });
  return { deleted: true };
};

// ─── Approvers and auditors ─────────────────────────────────────────────

export const listApprovers = async (ctx: DocContext, docId: string) => {
  const doc = await findVisibleDocument(ctx, docId);
  const users = await prisma.user.findMany({
    where: { id: { in: doc.approvers.map((a) => a.userId) } },
    select: { id: true, name: true, email: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  return doc.approvers.map((a) => ({
    userId: a.userId,
    name: byId.get(a.userId)?.name ?? null,
    email: byId.get(a.userId)?.email ?? null,
    role: a.role,
  }));
};

export const assignApprovers = async (
  ctx: DocContext,
  docId: string,
  input: { approverIds: string[]; auditorIds: string[] }
) => {
  requireEditor(ctx);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
    select: { id: true, status: true, classification: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  if (doc.status === 'ARCHIVED') {
    throw new DocumentationError('DOCUMENT_ARCHIVED', 409);
  }

  const approverIds = [...new Set(input.approverIds)];
  const auditorIds = [...new Set(input.auditorIds)];
  const members = await prisma.teamMember.findMany({
    where: {
      teamId: ctx.teamId,
      userId: { in: [...approverIds, ...auditorIds] },
    },
    select: { userId: true, role: true },
  });
  const roleById = new Map(members.map((m) => [m.userId, m.role]));

  for (const id of [...approverIds, ...auditorIds]) {
    if (!roleById.has(id))
      throw new DocumentationError('NOT_A_TEAM_MEMBER', 422);
  }
  // Restricted documents are for Owner and Admin only, auditors included
  if (
    doc.classification === 'RESTRICTED' &&
    [...approverIds, ...auditorIds].some(
      (id) => roleById.get(id) !== 'OWNER' && roleById.get(id) !== 'ADMIN'
    )
  ) {
    throw new DocumentationError('RESTRICTED_APPROVERS_ADMIN_ONLY', 422);
  }
  // Independence: AUDITOR-role users cannot approve (spec 3)
  if (approverIds.some((id) => roleById.get(id) === 'AUDITOR')) {
    throw new DocumentationError('AUDITOR_CANNOT_APPROVE', 422);
  }

  await prisma.$transaction(async (tx) => {
    await tx.documentationApprover.deleteMany({
      where: { documentationId: docId },
    });
    await tx.documentationApprover.createMany({
      data: [
        ...approverIds.map((userId) => ({
          documentationId: docId,
          userId,
          role: 'APPROVER' as const,
        })),
        ...auditorIds.map((userId) => ({
          documentationId: docId,
          userId,
          role: 'AUDITOR' as const,
        })),
      ],
    });
    await recordDocAudit(
      ctx,
      {
        action: 'document.approvers_assigned',
        documentationId: docId,
        metadata: { approverIds, auditorIds },
      },
      tx
    );
  });
  return listApprovers(ctx, docId);
};

// ─── Task linking (Appendix A) ──────────────────────────────────────────

export type LinkErrorCode =
  | 'DOCUMENT_NOT_FOUND'
  | 'DOCUMENT_ARCHIVED'
  | 'TASK_NOT_FOUND'
  | 'LINK_NOT_FOUND'
  | 'SYSTEM_LINK_LOCKED';

export class DocumentationLinkError extends DocumentationError {
  constructor(code: LinkErrorCode, status: number) {
    super(code, status);
  }
}

export const linkDocumentationToTasks = async (
  ctx: DocContext,
  args: {
    documentationId: string;
    taskIds: number[];
    linkType?: DocumentationLinkType;
    silent?: boolean;
  }
) => {
  const { documentationId, linkType = 'REFERENCE' } = args;
  const taskIds = [...new Set(args.taskIds)];
  if (taskIds.length === 0) return { created: 0, skipped: 0 };
  if (taskIds.length > MAX_BULK_LINKS) {
    throw new DocumentationError('TOO_MANY_LINKS', 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    const doc = await tx.documentation.findFirst({
      where: { id: documentationId, teamId: ctx.teamId },
      select: { id: true, status: true, title: true },
    });
    if (!doc) throw new DocumentationLinkError('DOCUMENT_NOT_FOUND', 404);
    if (doc.status === 'ARCHIVED') {
      throw new DocumentationLinkError('DOCUMENT_ARCHIVED', 409);
    }
    const tasks = await tx.task.findMany({
      where: { id: { in: taskIds }, teamId: ctx.teamId },
      select: { id: true, taskNumber: true },
    });
    if (tasks.length !== taskIds.length) {
      throw new DocumentationLinkError('TASK_NOT_FOUND', 404);
    }
    const created = await tx.documentationTask.createMany({
      data: taskIds.map((taskId) => ({
        documentationId,
        taskId,
        linkType,
        createdById: ctx.actor.userId,
      })),
      skipDuplicates: true,
    });
    if (created.count > 0) {
      await recordDocAudit(
        ctx,
        {
          action: 'document.task_linked',
          documentationId,
          metadata: { taskNumbers: tasks.map((t) => t.taskNumber), linkType },
        },
        tx
      );
    }
    return {
      created: created.count,
      skipped: taskIds.length - created.count,
      title: doc.title,
      tasks,
    };
  });

  if (result.created > 0 && !args.silent) {
    for (const task of result.tasks) {
      await appendTaskDocAudit(ctx, task.id, 'linked', result.title);
    }
    await emitDocEvent(ctx.teamId, 'documentation.task_linked', {
      documentationId,
      taskNumbers: result.tasks.map((t) => t.taskNumber),
      linkType,
    });
    const authors = await prisma.task.findMany({
      where: { id: { in: taskIds } },
      select: { authorId: true, taskNumber: true },
    });
    await notifyDoc({
      ctx,
      type: 'DOC_LINKED_TO_TASK',
      recipientIds: authors.map((a) => a.authorId),
      event: 'linked',
      vars: { title: result.title },
      link: documentationUrl(ctx.teamSlug, documentationId),
    });
  }
  return { created: result.created, skipped: result.skipped };
};

/** The plan's single-item operation stays as a thin wrapper. */
export const linkDocumentationToTask = (
  ctx: DocContext,
  documentationId: string,
  taskId: number
) => linkDocumentationToTasks(ctx, { documentationId, taskIds: [taskId] });

export const linkTaskToDocumentations = async (
  ctx: DocContext,
  args: { taskId: number; documentationIds: string[] }
) => {
  const ids = [...new Set(args.documentationIds)];
  let created = 0;
  for (const documentationId of ids) {
    const r = await linkDocumentationToTasks(ctx, {
      documentationId,
      taskIds: [args.taskId],
    });
    created += r.created;
  }
  return { created, skipped: ids.length - created };
};

export const unlinkDocumentationFromTask = async (
  ctx: DocContext,
  documentationId: string,
  taskId: number
) => {
  const doc = await prisma.documentation.findFirst({
    where: { id: documentationId, teamId: ctx.teamId },
    select: { title: true },
  });
  if (!doc) throw new DocumentationLinkError('DOCUMENT_NOT_FOUND', 404);

  const result = await prisma.documentationTask.deleteMany({
    where: {
      documentationId,
      taskId,
      linkType: 'REFERENCE',
      documentation: { teamId: ctx.teamId },
    },
  });
  if (result.count === 0) {
    const system = await prisma.documentationTask.findFirst({
      where: { documentationId, taskId, documentation: { teamId: ctx.teamId } },
      select: { id: true },
    });
    if (system) throw new DocumentationLinkError('SYSTEM_LINK_LOCKED', 409);
    throw new DocumentationLinkError('LINK_NOT_FOUND', 404);
  }
  await recordDocAudit(ctx, {
    action: 'document.task_unlinked',
    documentationId,
    metadata: { taskId },
  });
  await appendTaskDocAudit(ctx, taskId, 'unlinked', doc.title);
  await emitDocEvent(ctx.teamId, 'documentation.task_unlinked', {
    documentationId,
    taskId,
  });
  return { removed: result.count };
};

export const listTasksForDocumentation = async (
  ctx: DocContext,
  documentationId: string
): Promise<LinkedTaskInfo[]> => {
  await findVisibleDocument(ctx, documentationId);
  const rows = await prisma.documentationTask.findMany({
    where: { documentationId, documentation: { teamId: ctx.teamId } },
    orderBy: { createdAt: 'desc' },
    select: {
      linkType: true,
      createdAt: true,
      task: {
        select: {
          id: true,
          taskNumber: true,
          title: true,
          status: true,
          duedate: true,
        },
      },
    },
  });
  return rows.map((r) => ({
    linkType: r.linkType,
    createdAt: r.createdAt.toISOString(),
    task: { ...r.task, duedate: r.task.duedate?.toISOString() ?? null },
  }));
};

export const getDocumentationsForTask = async (
  ctx: DocContext,
  taskId: number
): Promise<LinkedDocumentInfo[]> => {
  const rows = await prisma.documentationTask.findMany({
    where: {
      taskId,
      documentation: {
        AND: [visibleDocumentsWhere(ctx)],
      },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      linkType: true,
      documentation: {
        select: {
          id: true,
          slug: true,
          title: true,
          type: true,
          classification: true,
          status: true,
          version: true,
        },
      },
    },
  });
  return rows;
};

/** Counts for task rows and Kanban cards, one query for the whole team. */
export const getDocumentCountsByTask = async (ctx: DocContext) => {
  // Only documents the viewer may see: a PLM badge must not reveal hidden ones
  const rows = await prisma.documentationTask.groupBy({
    by: ['taskId'],
    where: { documentation: visibleDocumentsWhere(ctx) },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((r) => [r.taskId, r._count._all]));
};

export const resolveTaskIdsByNumber = async (
  teamId: string,
  taskNumbers: number[]
) => {
  const unique = [...new Set(taskNumbers)];
  const tasks = await prisma.task.findMany({
    where: { teamId, taskNumber: { in: unique } },
    select: { id: true, taskNumber: true },
  });
  if (tasks.length !== unique.length) {
    throw new DocumentationLinkError('TASK_NOT_FOUND', 404);
  }
  return tasks;
};

// ─── Control mapping (v1.1) ─────────────────────────────────────────────

export const listDocumentControls = async (ctx: DocContext, docId: string) => {
  await findVisibleDocument(ctx, docId);
  return prisma.documentationControl.findMany({
    where: { documentationId: docId },
    select: { framework: true, controlId: true },
    orderBy: [{ framework: 'asc' }, { controlId: 'asc' }],
  });
};

export const setDocumentControls = async (
  ctx: DocContext,
  docId: string,
  controls: { framework: string; controlId: string }[]
) => {
  requireEditor(ctx);
  const doc = await prisma.documentation.findFirst({
    where: { id: docId, teamId: ctx.teamId },
    select: { id: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  const unique = [
    ...new Map(
      controls.map((c) => [`${c.framework}:${c.controlId}`, c])
    ).values(),
  ];
  await prisma.$transaction(async (tx) => {
    await tx.documentationControl.deleteMany({
      where: { documentationId: docId },
    });
    await tx.documentationControl.createMany({
      data: unique.map((c) => ({ documentationId: docId, ...c })),
    });
    await recordDocAudit(
      ctx,
      {
        action: 'document.controls_set',
        documentationId: docId,
        metadata: { count: unique.length },
      },
      tx
    );
  });
  return unique;
};

/** "Policies covering this control" for the control detail and SoA export. */
export const getDocumentsForControl = async (
  ctx: DocContext,
  framework: string,
  controlId: string
) => {
  const rows = await prisma.documentationControl.findMany({
    where: {
      framework,
      controlId,
      documentation: {
        AND: [visibleDocumentsWhere(ctx), { status: 'PUBLISHED' }],
      },
    },
    select: {
      documentation: {
        select: {
          id: true,
          slug: true,
          title: true,
          version: true,
          type: true,
        },
      },
    },
  });
  return rows.map((r) => r.documentation);
};

export const getPolicyReferencesByControl = async (
  ctx: DocContext,
  framework: string
) => {
  const rows = await prisma.documentationControl.findMany({
    where: {
      framework,
      documentation: {
        AND: [visibleDocumentsWhere(ctx), { status: 'PUBLISHED' }],
      },
    },
    select: {
      controlId: true,
      documentation: { select: { title: true, version: true } },
    },
  });
  const map: Record<string, string[]> = {};
  for (const r of rows) {
    (map[r.controlId] ??= []).push(
      `${r.documentation.title} v${r.documentation.version}`
    );
  }
  return map;
};

// ─── Search ─────────────────────────────────────────────────────────────

export const searchDocumentation = async (ctx: DocContext, query: string) => {
  const q = query.trim();
  if (q.length < 2) return [];
  const rows = await prisma.documentation.findMany({
    where: {
      AND: [
        visibleDocumentsWhere(ctx),
        {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
            { content: { contains: q, mode: 'insensitive' } },
          ],
        },
      ],
    },
    select: { id: true, title: true, type: true, version: true, status: true },
    orderBy: { updatedAt: 'desc' },
    take: 8,
  });
  return rows;
};

export { documentationUrl };
