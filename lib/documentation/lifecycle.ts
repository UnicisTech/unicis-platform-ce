import type { RevisionStatusValue } from './constants';
import { MEMBER_VISIBLE_STATUSES, OPEN_REVISION_STATUSES } from './constants';

export type DocRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR';

export type TransitionContext = {
  kind: 'MINOR' | 'MAJOR';
  approverCount: number;
  changelog: string;
  requireMinorApproval: boolean;
  allApproved?: boolean;
  anyRejected?: boolean;
};

export type TransitionResult = { ok: true } | { ok: false; code: string };

/** Pure state machine for revision statuses (spec 5.1). */
export const checkTransition = (
  from: RevisionStatusValue,
  to: RevisionStatusValue,
  ctx: TransitionContext
): TransitionResult => {
  const fail = (code: string): TransitionResult => ({ ok: false, code });

  if (from === 'DRAFT' && to === 'IN_REVIEW') {
    if (ctx.approverCount < 1) return fail('APPROVER_REQUIRED');
    if (!ctx.changelog.trim()) return fail('CHANGELOG_REQUIRED');
    return { ok: true };
  }
  if (from === 'IN_REVIEW' && to === 'VALIDATED') {
    return ctx.allApproved ? { ok: true } : fail('APPROVALS_INCOMPLETE');
  }
  if (from === 'IN_REVIEW' && to === 'CHANGE_REQUESTED') {
    return ctx.anyRejected ? { ok: true } : fail('NO_REJECTION');
  }
  if (from === 'VALIDATED' && to === 'PUBLISHED') {
    return { ok: true };
  }
  if (from === 'DRAFT' && to === 'PUBLISHED') {
    if (ctx.kind !== 'MINOR') return fail('MAJOR_REQUIRES_APPROVAL');
    if (ctx.requireMinorApproval) return fail('MINOR_REQUIRES_APPROVAL');
    return { ok: true };
  }
  if (from === 'PUBLISHED' && to === 'DEPRECATED') return { ok: true };
  if (
    (from === 'DRAFT' || from === 'CHANGE_REQUESTED') &&
    to === 'DEPRECATED'
  ) {
    return { ok: true }; // superseded by a newer revision or archive
  }
  if (
    (from === 'IN_REVIEW' || from === 'VALIDATED') &&
    (to === 'DRAFT' || to === 'DEPRECATED')
  ) {
    return { ok: true }; // withdrawn or archived
  }
  return fail('INVALID_TRANSITION');
};

export const isOpenStatus = (status: RevisionStatusValue) =>
  OPEN_REVISION_STATUSES.includes(status);

export const canEditContent = (role: DocRole) =>
  role === 'OWNER' || role === 'ADMIN';

/**
 * Which revision statuses a viewer may read (spec 3):
 * Owner, Admin, Auditor read everything; assigned approvers read in-flight
 * revisions; Members read published/deprecated only.
 */
export const visibleRevisionStatuses = (
  role: DocRole,
  isAssignedApprover: boolean
): RevisionStatusValue[] | 'ALL' => {
  if (role === 'OWNER' || role === 'ADMIN' || role === 'AUDITOR') return 'ALL';
  if (isAssignedApprover) {
    return [
      ...MEMBER_VISIBLE_STATUSES,
      'IN_REVIEW',
      'CHANGE_REQUESTED',
      'VALIDATED',
    ];
  }
  return MEMBER_VISIBLE_STATUSES;
};

export const groupOfRevision = (revision: {
  status: RevisionStatusValue;
  publishedAt: Date | string | null;
}): 'published' | 'in_review' | 'drafts' => {
  if (revision.status === 'PUBLISHED') return 'published';
  if (revision.status === 'DEPRECATED' && revision.publishedAt) {
    return 'published';
  }
  if (revision.status === 'IN_REVIEW' || revision.status === 'VALIDATED') {
    return 'in_review';
  }
  return 'drafts';
};

/** Share/visibility rules (spec 7.1, acceptance 12 and 16). */
export const canUsePublicVisibility = (args: {
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  classification: string;
}) => args.status === 'PUBLISHED' && args.classification === 'PUBLIC';

export const canCreateShareLink = (args: {
  mode: 'OPEN' | 'ROSTER';
  classification: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}): TransitionResult => {
  if (args.status !== 'PUBLISHED') return { ok: false, code: 'NOT_PUBLISHED' };
  if (args.classification === 'RESTRICTED') {
    return { ok: false, code: 'RESTRICTED_NOT_SHAREABLE' };
  }
  if (args.mode === 'OPEN' && args.classification === 'CONFIDENTIAL') {
    return { ok: false, code: 'CONFIDENTIAL_NO_OPEN_LINK' };
  }
  return { ok: true };
};
