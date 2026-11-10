import type { Prisma } from '@/generated/client';
import { prisma } from '@/lib/prisma';
import {
  APPROVAL_TASK_DUE_DAYS,
  OPEN_REVISION_STATUSES,
  type ReviewCycle,
  type RevisionStatusValue,
} from '@/lib/documentation/constants';
import {
  requiresAcknowledgement,
  rolesThatCanRead,
} from '@/lib/documentation/access';
import { computeContentHash } from '@/lib/documentation/hash';
import { diffRevisionData } from '@/lib/documentation/diff';
import {
  checkTransition,
  visibleRevisionStatuses,
} from '@/lib/documentation/lifecycle';
import {
  addMonthsUtc,
  CYCLE_MONTHS,
  nextReviewDate,
} from '@/lib/documentation/review-cycle';
import type {
  DocumentationRevisionDetails,
  DocumentationRevisionSummary,
} from 'types/documentation';
import { createTask } from 'models/task';
import {
  DocumentationError,
  type DocContext,
  documentationUrl,
  emitDocEvent,
  getDocumentationSettings,
  getReaderIds,
  notifyDoc,
  ownerAndApprovers,
  recordDocAudit,
  requireEditor,
  userNames,
} from './documentation-core';
import {
  linkDocumentationToTasks,
  toRevisionDetails,
  visibleDocumentsWhere,
} from './documentation';
import { reinviteRosterForRevision } from './documentation-share';

const detailSelect = {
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
    select: { userId: true, decision: true, comment: true, decidedAt: true },
    orderBy: { decidedAt: 'asc' as const },
  },
} satisfies Prisma.DocumentationRevisionSelect;

type Tx = Prisma.TransactionClient;

// ─── Loading and visibility ─────────────────────────────────────────────

const loadDoc = async (ctx: DocContext, docId: string) => {
  const doc = await prisma.documentation.findFirst({
    where: { AND: [visibleDocumentsWhere(ctx), { id: docId }] },
    include: { approvers: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
  return doc;
};

const allowedStatuses = (
  ctx: DocContext,
  approvers: { userId: string; role: string }[]
): RevisionStatusValue[] | 'ALL' =>
  visibleRevisionStatuses(
    ctx.actor.role,
    approvers.some(
      (a) => a.userId === ctx.actor.userId && a.role === 'APPROVER'
    )
  );

const statusFilter = (
  allowed: RevisionStatusValue[] | 'ALL'
): Prisma.DocumentationRevisionWhereInput =>
  allowed === 'ALL' ? {} : { status: { in: allowed } };

export const listRevisions = async (
  ctx: DocContext,
  docId: string
): Promise<DocumentationRevisionSummary[]> => {
  const doc = await prisma.documentation.findFirst({
    where: { AND: [visibleDocumentsWhere(ctx), { id: docId }] },
    include: { approvers: true },
  });
  if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);

  const rows = await prisma.documentationRevision.findMany({
    where: {
      documentationId: docId,
      ...statusFilter(allowedStatuses(ctx, doc.approvers)),
    },
    orderBy: { versionNumber: 'desc' },
    select: {
      id: true,
      versionNumber: true,
      kind: true,
      status: true,
      title: true,
      changelog: true,
      createdById: true,
      createdAt: true,
      publishedAt: true,
      contentHash: true,
    },
  });
  const names = await userNames(rows.map((r) => r.createdById));
  return rows.map((r) => ({
    ...r,
    createdByName: names.get(r.createdById) ?? null,
    createdAt: r.createdAt.toISOString(),
    publishedAt: r.publishedAt?.toISOString() ?? null,
  }));
};

export const getRevision = async (
  ctx: DocContext,
  docId: string,
  revisionId: string
): Promise<DocumentationRevisionDetails> => {
  const doc = await loadDoc(ctx, docId);
  const row = await prisma.documentationRevision.findFirst({
    where: {
      id: revisionId,
      documentationId: docId,
      ...statusFilter(allowedStatuses(ctx, doc.approvers)),
    },
    select: detailSelect,
  });
  if (!row) throw new DocumentationError('REVISION_NOT_FOUND', 404);
  const names = await userNames([
    row.createdById,
    ...row.approvals.map((a) => a.userId),
  ]);
  return toRevisionDetails(row, names);
};

export const diffRevisions = async (
  ctx: DocContext,
  docId: string,
  fromId: string,
  toId: string
) => {
  const [from, to] = await Promise.all([
    getRevision(ctx, docId, fromId),
    getRevision(ctx, docId, toId),
  ]);
  return {
    from: { id: from.id, versionNumber: from.versionNumber },
    to: { id: to.id, versionNumber: to.versionNumber },
    diff: diffRevisionData(from, to),
    attachments: {
      from: from.attachments.map((a) => a.filename),
      to: to.attachments.map((a) => a.filename),
    },
  };
};

// ─── Mirror ─────────────────────────────────────────────────────────────

/** Keeps Documentation.version/content/title in step with the revisions. */
const syncMirror = async (tx: Tx, docId: string, actorId: string) => {
  const published = await tx.documentationRevision.findFirst({
    where: { documentationId: docId, status: 'PUBLISHED' },
    orderBy: { versionNumber: 'desc' },
  });
  const current =
    published ??
    (await tx.documentationRevision.findFirst({
      where: { documentationId: docId },
      orderBy: { versionNumber: 'desc' },
    }));
  if (!current) return;
  await tx.documentation.update({
    where: { id: docId },
    data: {
      version: current.versionNumber,
      content: current.content,
      ...(published ? { title: published.title } : {}),
      updatedBy: actorId,
    },
  });
};

const attachmentHashes = (attachments: { sha256: string | null }[]) =>
  attachments.map((a) => a.sha256).filter((h): h is string => !!h);

// ─── Saving revisions ───────────────────────────────────────────────────

const openRevisionOf = (tx: Tx | typeof prisma, docId: string) =>
  tx.documentationRevision.findFirst({
    where: { documentationId: docId, status: { in: OPEN_REVISION_STATUSES } },
    include: { attachments: true },
  });

const copyAttachments = async (
  tx: Tx,
  fromRevisionId: string,
  toRevisionId: string
) => {
  const files = await tx.attachment.findMany({
    where: { documentationRevisionId: fromRevisionId },
  });
  for (const file of files) {
    const id = crypto.randomUUID();
    await tx.attachment.create({
      data: {
        id,
        documentationRevisionId: toRevisionId,
        filename: file.filename,
        fileData: file.fileData,
        url: `/attachments/${id}`,
        sha256: file.sha256,
      },
    });
  }
};

/**
 * Every explicit save creates a revision (spec 5.6). Returns { unchanged: true }
 * when nothing differs from the revision the editor was based on.
 */
export const createRevision = async (
  ctx: DocContext,
  docId: string,
  input: {
    title: string;
    content: string;
    changelog?: string;
    kind?: 'MINOR' | 'MAJOR';
    baseVersionNumber?: number;
  }
) => {
  requireEditor(ctx);
  const title = input.title.trim();

  return prisma.$transaction(async (tx) => {
    const doc = await tx.documentation.findFirst({
      where: { id: docId, teamId: ctx.teamId },
    });
    if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
    if (doc.status === 'ARCHIVED') {
      throw new DocumentationError('DOCUMENT_ARCHIVED', 409);
    }

    const latest = await tx.documentationRevision.findFirst({
      where: { documentationId: docId },
      orderBy: { versionNumber: 'desc' },
    });
    if (
      input.baseVersionNumber !== undefined &&
      latest &&
      latest.versionNumber !== input.baseVersionNumber
    ) {
      throw new DocumentationError('REVISION_CONFLICT', 409);
    }

    const open = await openRevisionOf(tx, docId);
    if (open && (open.status === 'IN_REVIEW' || open.status === 'VALIDATED')) {
      throw new DocumentationError('REVISION_LOCKED', 409);
    }
    const published = await tx.documentationRevision.findFirst({
      where: { documentationId: docId, status: 'PUBLISHED' },
      include: { attachments: true },
    });
    const base = open ?? published ?? null;

    if (base) {
      const baseHash = computeContentHash({
        title: base.title,
        content: base.content,
        attachmentHashes: attachmentHashes(base.attachments),
      });
      const nextHash = computeContentHash({
        title,
        content: input.content,
        attachmentHashes: attachmentHashes(base.attachments),
      });
      // Compares content hashes to detect an unchanged revision; they are not secrets.
      // bearer:disable javascript_lang_observable_timing
      if (baseHash === nextHash) {
        return { unchanged: true as const, revision: null };
      }
    }

    const kind = input.kind ?? 'MINOR';
    if (kind === 'MAJOR' && !(input.changelog ?? '').trim()) {
      throw new DocumentationError('CHANGELOG_REQUIRED', 422);
    }

    const versionNumber = (latest?.versionNumber ?? 0) + 1;
    const created = await tx.documentationRevision.create({
      data: {
        documentationId: docId,
        versionNumber,
        kind,
        status: 'DRAFT',
        title,
        content: input.content,
        contentHash: computeContentHash({
          title,
          content: input.content,
          attachmentHashes: attachmentHashes(base?.attachments ?? []),
        }),
        changelog: (input.changelog ?? '').trim(),
        createdById: ctx.actor.userId,
      },
    });
    if (base) await copyAttachments(tx, base.id, created.id);

    // Only one open revision: the previous open draft is superseded
    if (open) {
      await tx.documentationRevision.update({
        where: { id: open.id },
        data: { status: 'DEPRECATED' },
      });
      await tx.documentationTask.deleteMany({
        where: { documentationId: docId, linkType: 'APPROVAL' },
      });
    }
    await syncMirror(tx, docId, ctx.actor.userId);
    await recordDocAudit(
      ctx,
      {
        action: 'revision.created',
        documentationId: docId,
        revisionId: created.id,
        metadata: { versionNumber, kind },
      },
      tx
    );
    return { unchanged: false as const, revision: created };
  });
};

/** Opens (or returns) the single open draft; used before uploading files. */
export const ensureOpenDraft = async (ctx: DocContext, docId: string) => {
  requireEditor(ctx);
  return prisma.$transaction(async (tx) => {
    const doc = await tx.documentation.findFirst({
      where: { id: docId, teamId: ctx.teamId },
    });
    if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
    if (doc.status === 'ARCHIVED') {
      throw new DocumentationError('DOCUMENT_ARCHIVED', 409);
    }
    const open = await openRevisionOf(tx, docId);
    if (open) {
      if (open.status !== 'DRAFT' && open.status !== 'CHANGE_REQUESTED') {
        throw new DocumentationError('REVISION_LOCKED', 409);
      }
      return open;
    }
    const published = await tx.documentationRevision.findFirst({
      where: { documentationId: docId, status: 'PUBLISHED' },
    });
    const latest = await tx.documentationRevision.findFirst({
      where: { documentationId: docId },
      orderBy: { versionNumber: 'desc' },
    });
    if (!published || !latest)
      throw new DocumentationError('NO_BASE_REVISION', 409);
    const draft = await tx.documentationRevision.create({
      data: {
        documentationId: docId,
        versionNumber: latest.versionNumber + 1,
        kind: 'MINOR',
        status: 'DRAFT',
        title: published.title,
        content: published.content,
        contentHash: published.contentHash,
        changelog: '',
        createdById: ctx.actor.userId,
      },
    });
    await copyAttachments(tx, published.id, draft.id);
    await syncMirror(tx, docId, ctx.actor.userId);
    return { ...draft, attachments: [] };
  });
};

/** Attachments change a draft's file set, so its hash is recomputed (spec 4.2). */
export const refreshDraftHash = async (revisionId: string) => {
  const revision = await prisma.documentationRevision.findUnique({
    where: { id: revisionId },
    include: { attachments: { select: { sha256: true } } },
  });
  if (!revision || revision.status !== 'DRAFT') return;
  await prisma.documentationRevision.update({
    where: { id: revisionId },
    data: {
      contentHash: computeContentHash({
        title: revision.title,
        content: revision.content,
        attachmentHashes: attachmentHashes(revision.attachments),
      }),
    },
  });
};

export const assertDraftAttachable = async (
  ctx: DocContext,
  docId: string,
  revisionId: string
) => {
  requireEditor(ctx);
  const revision = await prisma.documentationRevision.findFirst({
    where: {
      id: revisionId,
      documentationId: docId,
      documentation: { teamId: ctx.teamId },
    },
  });
  if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);
  if (revision.status !== 'DRAFT') {
    throw new DocumentationError('REVISION_FROZEN', 409);
  }
  return revision;
};

// ─── Approval workflow ──────────────────────────────────────────────────

const setApprovalTaskStatus = async (
  tx: Tx,
  docId: string,
  status: 'done' | 'failed'
) => {
  const links = await tx.documentationTask.findMany({
    where: { documentationId: docId, linkType: 'APPROVAL' },
    select: { taskId: true },
  });
  if (links.length) {
    await tx.task.updateMany({
      where: { id: { in: links.map((l) => l.taskId) } },
      data: { status },
    });
  }
  await tx.documentationTask.deleteMany({
    where: { documentationId: docId, linkType: 'APPROVAL' },
  });
};

const eligibleApproverIds = (
  approvers: { userId: string; role: string }[],
  authorId: string,
  segregation: boolean
) =>
  approvers
    .filter((a) => a.role === 'APPROVER')
    .map((a) => a.userId)
    .filter((id) => !(segregation && id === authorId));

export const submitForApproval = async (
  ctx: DocContext,
  docId: string,
  revisionId: string,
  input: { changelog?: string } = {}
) => {
  requireEditor(ctx);
  const settings = await getDocumentationSettings(ctx.teamId);
  const doc = await loadDoc(ctx, docId);
  if (doc.status === 'ARCHIVED')
    throw new DocumentationError('DOCUMENT_ARCHIVED', 409);

  const revision = await prisma.documentationRevision.findFirst({
    where: { id: revisionId, documentationId: docId },
  });
  if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);

  const changelog = revision.changelog.trim() || (input.changelog ?? '').trim();
  const eligible = eligibleApproverIds(
    doc.approvers,
    revision.createdById,
    settings.segregationOfDuties
  );
  const check = checkTransition(revision.status, 'IN_REVIEW', {
    kind: revision.kind,
    approverCount: eligible.length,
    changelog,
    requireMinorApproval: settings.requireMinorApproval,
  });
  if (!check.ok) throw new DocumentationError(check.code, 422);

  const dueDate = new Date(Date.now() + APPROVAL_TASK_DUE_DAYS * 86_400_000);
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.documentationRevision.update({
      where: { id: revisionId },
      data: {
        status: 'IN_REVIEW',
        submittedById: ctx.actor.userId,
        ...(revision.changelog.trim() ? {} : { changelog }),
      },
    });
    await recordDocAudit(
      ctx,
      {
        action: 'revision.submitted',
        documentationId: docId,
        revisionId,
        metadata: { versionNumber: revision.versionNumber },
      },
      tx
    );
    return row;
  });

  // System task (generic text: drafts must not leak titles to other roles)
  const task = await createTask({
    authorId: ctx.actor.userId,
    teamId: ctx.teamId,
    title: `Document approval request (v${revision.versionNumber})`,
    status: 'todo',
    priority: 'medium',
    duedate: dueDate,
    description: `Review and approve revision v${revision.versionNumber}. Open the linked document to decide.`,
  });
  await linkDocumentationToTasks(ctx, {
    documentationId: docId,
    taskIds: [task.id],
    linkType: 'APPROVAL',
    silent: true,
  });

  await notifyDoc({
    ctx,
    type: 'DOC_APPROVAL_REQUESTED',
    recipientIds: eligible,
    event: 'approval-requested',
    vars: { title: revision.title, version: revision.versionNumber },
    link: documentationUrl(ctx.teamSlug, docId, 'approvals'),
    deferEmail: true,
    dedupeKey: (id) => `doc-approval-requested:${revisionId}:${id}`,
  });
  return updated;
};

/** Withdraw keeps history: the locked revision is superseded by a new draft. */
export const withdrawSubmission = async (
  ctx: DocContext,
  docId: string,
  revisionId: string
) => {
  requireEditor(ctx);
  return prisma.$transaction(async (tx) => {
    const revision = await tx.documentationRevision.findFirst({
      where: {
        id: revisionId,
        documentationId: docId,
        documentation: { teamId: ctx.teamId },
      },
      include: { attachments: true },
    });
    if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);
    const check = checkTransition(revision.status, 'DRAFT', {
      kind: revision.kind,
      approverCount: 0,
      changelog: revision.changelog,
      requireMinorApproval: false,
    });
    if (!check.ok) throw new DocumentationError(check.code, 409);

    const latest = await tx.documentationRevision.findFirst({
      where: { documentationId: docId },
      orderBy: { versionNumber: 'desc' },
    });
    await tx.documentationRevision.update({
      where: { id: revisionId },
      data: { status: 'DEPRECATED' },
    });
    const draft = await tx.documentationRevision.create({
      data: {
        documentationId: docId,
        versionNumber: (latest?.versionNumber ?? revision.versionNumber) + 1,
        kind: revision.kind,
        status: 'DRAFT',
        title: revision.title,
        content: revision.content,
        contentHash: revision.contentHash,
        changelog: revision.changelog,
        createdById: ctx.actor.userId,
      },
    });
    await copyAttachments(tx, revision.id, draft.id);
    await setApprovalTaskStatus(tx, docId, 'failed');
    await syncMirror(tx, docId, ctx.actor.userId);
    await recordDocAudit(
      ctx,
      {
        action: 'revision.withdrawn',
        documentationId: docId,
        revisionId,
        metadata: { newRevisionId: draft.id },
      },
      tx
    );
    return draft;
  });
};

export const decideApproval = async (
  ctx: DocContext,
  docId: string,
  revisionId: string,
  input: { decision: 'APPROVED' | 'REJECTED'; comment?: string }
) => {
  const settings = await getDocumentationSettings(ctx.teamId);
  const doc = await loadDoc(ctx, docId);
  const isApprover = doc.approvers.some(
    (a) => a.userId === ctx.actor.userId && a.role === 'APPROVER'
  );
  if (!isApprover || ctx.actor.role === 'AUDITOR') {
    throw new DocumentationError('NOT_AN_ASSIGNED_APPROVER', 403);
  }

  const comment = (input.comment ?? '').trim();
  if (input.decision === 'REJECTED' && !comment) {
    throw new DocumentationError('COMMENT_REQUIRED', 422);
  }

  const result = await prisma.$transaction(async (tx) => {
    const revision = await tx.documentationRevision.findFirst({
      where: { id: revisionId, documentationId: docId },
      include: { approvals: true },
    });
    if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);
    if (revision.status !== 'IN_REVIEW') {
      throw new DocumentationError('REVISION_NOT_IN_REVIEW', 409);
    }
    if (
      settings.segregationOfDuties &&
      revision.createdById === ctx.actor.userId
    ) {
      throw new DocumentationError('SEGREGATION_OF_DUTIES', 403);
    }
    if (revision.approvals.some((a) => a.userId === ctx.actor.userId)) {
      throw new DocumentationError('ALREADY_DECIDED', 409);
    }

    await tx.documentationApproval.create({
      data: {
        revisionId,
        userId: ctx.actor.userId,
        decision: input.decision,
        comment,
      },
    });

    const approvals = [
      ...revision.approvals,
      { userId: ctx.actor.userId, decision: input.decision },
    ];
    const eligible = eligibleApproverIds(
      doc.approvers,
      revision.createdById,
      settings.segregationOfDuties
    );
    const anyRejected = approvals.some((a) => a.decision === 'REJECTED');
    const allApproved = eligible.every((id) =>
      approvals.some((a) => a.userId === id && a.decision === 'APPROVED')
    );

    let status: RevisionStatusValue = 'IN_REVIEW';
    if (anyRejected) {
      const check = checkTransition('IN_REVIEW', 'CHANGE_REQUESTED', {
        kind: revision.kind,
        approverCount: eligible.length,
        changelog: revision.changelog,
        requireMinorApproval: false,
        anyRejected,
      });
      if (check.ok) status = 'CHANGE_REQUESTED';
    } else if (allApproved) {
      status = 'VALIDATED';
    }

    if (status !== 'IN_REVIEW') {
      await tx.documentationRevision.update({
        where: { id: revisionId },
        data: { status },
      });
      await setApprovalTaskStatus(tx, docId, 'done');
    }
    await recordDocAudit(
      ctx,
      {
        action: 'revision.decision',
        documentationId: docId,
        revisionId,
        metadata: { decision: input.decision, resulting: status },
      },
      tx
    );
    return { status, revision };
  });

  await emitDocEvent(ctx.teamId, 'documentation.approval_decided', {
    documentationId: docId,
    revisionId,
    decision: input.decision,
    status: result.status,
  });

  const requesters = [
    doc.ownerId,
    result.revision.createdById,
    result.revision.submittedById,
  ].filter((id): id is string => !!id);
  const link = documentationUrl(ctx.teamSlug, docId, 'approvals');
  await notifyDoc({
    ctx,
    type: 'DOC_APPROVAL_DECIDED',
    recipientIds: requesters,
    event: input.decision === 'APPROVED' ? 'approved' : 'changes-requested',
    vars: {
      title: result.revision.title,
      version: result.revision.versionNumber,
      name: ctx.actor.name,
    },
    link,
  });
  if (result.status === 'VALIDATED') {
    await notifyDoc({
      ctx,
      type: 'DOC_VALIDATED',
      recipientIds: requesters,
      event: 'validated',
      vars: {
        title: result.revision.title,
        version: result.revision.versionNumber,
      },
      link,
    });
  }
  return { status: result.status };
};

// ─── Publish ────────────────────────────────────────────────────────────

export const publishRevision = async (
  ctx: DocContext,
  docId: string,
  revisionId: string
) => {
  requireEditor(ctx);
  const settings = await getDocumentationSettings(ctx.teamId);

  const outcome = await prisma.$transaction(async (tx) => {
    const doc = await tx.documentation.findFirst({
      where: { id: docId, teamId: ctx.teamId },
    });
    if (!doc) throw new DocumentationError('DOCUMENT_NOT_FOUND', 404);
    if (doc.status === 'ARCHIVED') {
      throw new DocumentationError('DOCUMENT_ARCHIVED', 409);
    }
    const revision = await tx.documentationRevision.findFirst({
      where: { id: revisionId, documentationId: docId },
      include: { attachments: { select: { sha256: true } } },
    });
    if (!revision) throw new DocumentationError('REVISION_NOT_FOUND', 404);

    const check = checkTransition(revision.status, 'PUBLISHED', {
      kind: revision.kind,
      approverCount: 0,
      changelog: revision.changelog,
      requireMinorApproval: settings.requireMinorApproval,
    });
    if (!check.ok) throw new DocumentationError(check.code, 422);
    if (revision.kind === 'MAJOR' && !revision.changelog.trim()) {
      throw new DocumentationError('CHANGELOG_REQUIRED', 422);
    }

    // Files are frozen now and included in the hash
    const contentHash = computeContentHash({
      title: revision.title,
      content: revision.content,
      attachmentHashes: attachmentHashes(revision.attachments),
    });

    await tx.documentationRevision.updateMany({
      where: { documentationId: docId, status: 'PUBLISHED' },
      data: { status: 'DEPRECATED' },
    });
    const publishedAt = new Date();
    await tx.documentationRevision.update({
      where: { id: revisionId },
      data: { status: 'PUBLISHED', publishedAt, contentHash },
    });

    let reviewDate = doc.reviewDate;
    let needsReviewTask = false;
    if (doc.reviewCycle && (!reviewDate || reviewDate <= publishedAt)) {
      reviewDate = nextReviewDate(publishedAt, doc.reviewCycle as ReviewCycle);
      needsReviewTask = true;
    }
    await tx.documentation.update({
      where: { id: docId },
      data: { status: 'PUBLISHED', reviewDate, updatedBy: ctx.actor.userId },
    });
    await syncMirror(tx, docId, ctx.actor.userId);
    await recordDocAudit(
      ctx,
      {
        action: 'revision.published',
        documentationId: docId,
        revisionId,
        metadata: {
          versionNumber: revision.versionNumber,
          kind: revision.kind,
          contentHash,
        },
      },
      tx
    );
    return { doc, revision, needsReviewTask, reviewDate };
  });

  const { doc, revision } = outcome;
  if (outcome.needsReviewTask && outcome.reviewDate) {
    await createReviewTask(ctx, docId, doc.title, outcome.reviewDate);
  }

  await emitDocEvent(ctx.teamId, 'documentation.revision_published', {
    documentationId: docId,
    revisionId,
    versionNumber: revision.versionNumber,
    kind: revision.kind,
  });

  const link = documentationUrl(ctx.teamSlug, docId);
  const vars = { title: revision.title, version: revision.versionNumber };
  if (revision.kind === 'MAJOR') {
    // Only people who may read this document (type and classification)
    let recipients = await getReaderIds(ctx.teamId, {
      roles: rolesThatCanRead(doc),
    });
    if (doc.noticeAudience === 'ASSIGNEES') {
      const linked = await prisma.documentationTask.findMany({
        where: { documentationId: docId },
        select: { task: { select: { authorId: true } } },
      });
      const assignees = new Set(linked.map((l) => l.task.authorId));
      recipients = recipients.filter((id) => assignees.has(id));
    }
    await notifyDoc({
      ctx,
      type: 'DOC_MAJOR_PUBLISHED',
      recipientIds: recipients,
      // Only policies, procedures and processes ask for acknowledgement
      event: requiresAcknowledgement(doc.type)
        ? 'major-published'
        : 'minor-published',
      vars,
      link,
      dedupeKey: (id) => `doc-major-published:${revisionId}:${id}`,
    });
    await reinviteRosterForRevision(ctx, docId, revisionId);
  } else if (doc.notifyOnMinor) {
    await notifyDoc({
      ctx,
      type: 'DOC_MINOR_PUBLISHED',
      recipientIds: await getReaderIds(ctx.teamId, {
        roles: rolesThatCanRead(doc),
      }),
      event: 'minor-published',
      vars,
      link,
      dedupeKey: (id) => `doc-minor-published:${revisionId}:${id}`,
    });
  }
  return { published: true, versionNumber: revision.versionNumber };
};

// ─── Periodic review ────────────────────────────────────────────────────

const createReviewTask = async (
  ctx: DocContext,
  docId: string,
  title: string,
  dueDate: Date
) => {
  const existing = await prisma.documentationTask.count({
    where: { documentationId: docId, linkType: 'REVIEW' },
  });
  if (existing > 0) return null;
  const task = await createTask({
    authorId: ctx.actor.userId,
    teamId: ctx.teamId,
    title: `Review document: ${title}`,
    status: 'todo',
    priority: 'medium',
    duedate: dueDate,
    description:
      'Periodic review. Open the linked document and record the review outcome.',
  });
  await linkDocumentationToTasks(ctx, {
    documentationId: docId,
    taskIds: [task.id],
    linkType: 'REVIEW',
    silent: true,
  });
  return task;
};

export const setReviewCycle = async (
  ctx: DocContext,
  docId: string,
  input: { reviewCycle: ReviewCycle | null; reviewDate?: string | null }
) => {
  requireEditor(ctx);
  const doc = await loadDoc(ctx, docId);
  if (doc.status === 'ARCHIVED')
    throw new DocumentationError('DOCUMENT_ARCHIVED', 409);

  let reviewDate: Date | null = doc.reviewDate;
  if (input.reviewDate) {
    reviewDate = new Date(input.reviewDate);
    if (reviewDate <= new Date()) {
      throw new DocumentationError('REVIEW_DATE_NOT_FUTURE', 422);
    }
  } else if (
    input.reviewCycle &&
    (!reviewDate ||
      reviewDate <= new Date() ||
      input.reviewCycle !== doc.reviewCycle)
  ) {
    // A new or changed cycle reschedules the next review from today
    reviewDate = nextReviewDate(new Date(), input.reviewCycle);
  } else if (!input.reviewCycle) {
    reviewDate = null;
  }

  await prisma.$transaction(async (tx) => {
    await tx.documentation.update({
      where: { id: docId },
      data: {
        reviewCycle: input.reviewCycle,
        reviewDate,
        updatedBy: ctx.actor.userId,
      },
    });
    if (!input.reviewCycle) {
      await tx.documentationTask.deleteMany({
        where: { documentationId: docId, linkType: 'REVIEW' },
      });
    } else if (reviewDate) {
      // Keep the open review task in step with the new date
      const open = await tx.documentationTask.findMany({
        where: { documentationId: docId, linkType: 'REVIEW' },
        select: { taskId: true },
      });
      if (open.length) {
        await tx.task.updateMany({
          where: { id: { in: open.map((l) => l.taskId) } },
          data: { duedate: reviewDate },
        });
      }
    }
    await recordDocAudit(
      ctx,
      {
        action: 'document.review_cycle_set',
        documentationId: docId,
        metadata: { reviewCycle: input.reviewCycle, reviewDate },
      },
      tx
    );
  });

  // The first review task is created once the document is published
  if (input.reviewCycle && reviewDate && doc.status === 'PUBLISHED') {
    await createReviewTask(ctx, docId, doc.title, reviewDate);
  }
  return { reviewCycle: input.reviewCycle, reviewDate };
};

export const completeReview = async (
  ctx: DocContext,
  docId: string,
  input: {
    outcome: 'NO_CHANGE' | 'CHANGE_NEEDED';
    note?: string;
    taskId?: number;
  }
) => {
  const doc = await loadDoc(ctx, docId);
  const isAssigned = doc.approvers.some(
    (a) => a.userId === ctx.actor.userId && a.role === 'APPROVER'
  );
  if (
    !(ctx.actor.role === 'OWNER' || ctx.actor.role === 'ADMIN' || isAssigned)
  ) {
    throw new DocumentationError('FORBIDDEN', 403);
  }
  if (doc.status !== 'PUBLISHED') {
    throw new DocumentationError('NOT_PUBLISHED', 409);
  }
  const published = await prisma.documentationRevision.findFirst({
    where: { documentationId: docId, status: 'PUBLISHED' },
  });
  if (!published) throw new DocumentationError('NOT_PUBLISHED', 409);

  const note = (input.note ?? '').trim();
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const review = await tx.documentationReview.create({
      data: {
        documentationId: docId,
        revisionId: published.id,
        reviewedById: ctx.actor.userId,
        outcome: input.outcome,
        note,
        taskId: input.taskId ?? null,
      },
    });

    // Close the review task and remove its system link
    const links = await tx.documentationTask.findMany({
      where: { documentationId: docId, linkType: 'REVIEW' },
      select: { taskId: true },
    });
    if (links.length) {
      await tx.task.updateMany({
        where: { id: { in: links.map((l) => l.taskId) } },
        data: { status: 'done' },
      });
    }
    await tx.documentationTask.deleteMany({
      where: { documentationId: docId, linkType: 'REVIEW' },
    });

    let nextDate: Date | null = null;
    if (input.outcome === 'NO_CHANGE') {
      if (doc.reviewCycle) {
        // Quarterly and biannual do not fit TaskRecurrence units, so the next
        // review task is created on completion instead of a recurring series.
        nextDate = addMonthsUtc(
          now,
          CYCLE_MONTHS[doc.reviewCycle as ReviewCycle]
        );
      }
      await tx.documentation.update({
        where: { id: docId },
        data: { reviewDate: nextDate, updatedBy: ctx.actor.userId },
      });
    } else {
      const open = await openRevisionOf(tx, docId);
      if (!open) {
        const latest = await tx.documentationRevision.findFirst({
          where: { documentationId: docId },
          orderBy: { versionNumber: 'desc' },
        });
        const draft = await tx.documentationRevision.create({
          data: {
            documentationId: docId,
            versionNumber:
              (latest?.versionNumber ?? published.versionNumber) + 1,
            kind: 'MINOR',
            status: 'DRAFT',
            title: published.title,
            content: published.content,
            contentHash: published.contentHash,
            changelog: `Review: change needed${note ? ` — ${note}` : ''}`,
            createdById: ctx.actor.userId,
          },
        });
        await copyAttachments(tx, published.id, draft.id);
        await syncMirror(tx, docId, ctx.actor.userId);
      }
    }
    await recordDocAudit(
      ctx,
      {
        action: 'document.review_completed',
        documentationId: docId,
        revisionId: published.id,
        metadata: { outcome: input.outcome, reviewId: review.id },
      },
      tx
    );
    return { review, nextDate };
  });

  if (result.nextDate) {
    await createReviewTask(ctx, docId, doc.title, result.nextDate);
  }
  await notifyDoc({
    ctx,
    type: 'DOC_REVIEW_COMPLETED',
    recipientIds: [
      ...(doc.ownerId ? [doc.ownerId] : []),
      ...doc.approvers.filter((a) => a.role === 'AUDITOR').map((a) => a.userId),
    ],
    event: 'review-completed',
    vars: { title: doc.title },
    link: documentationUrl(ctx.teamSlug, docId),
  });
  return result.review;
};

export const listReviews = async (ctx: DocContext, docId: string) => {
  const doc = await loadDoc(ctx, docId);
  if (
    ctx.actor.role === 'MEMBER' &&
    !doc.approvers.some((a) => a.userId === ctx.actor.userId)
  ) {
    throw new DocumentationError('FORBIDDEN', 403);
  }
  return prisma.documentationReview.findMany({
    where: { documentationId: docId },
    orderBy: { reviewedAt: 'desc' },
    take: 100,
  });
};

export { ownerAndApprovers };
