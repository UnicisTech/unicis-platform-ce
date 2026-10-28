export const DOCUMENTATION_TYPES = [
  'POLICY',
  'PROCEDURE',
  'PROCESS',
  'PLAN',
  'REGISTER',
  'RECORD',
  'REPORT',
  'TEMPLATE',
] as const;

export const DOCUMENTATION_CLASSIFICATIONS = [
  'PUBLIC',
  'INTERNAL',
  'CONFIDENTIAL',
  'RESTRICTED',
] as const;

export const REVIEW_CYCLES = ['quarterly', 'biannual', 'annual'] as const;

export const REVISION_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'CHANGE_REQUESTED',
  'VALIDATED',
  'PUBLISHED',
  'DEPRECATED',
] as const;

export const DOCUMENTATION_LOCALES = [
  'en',
  'fr',
  'de',
  'es',
  'it',
  'ja',
  'pt',
] as const;

export const PAGE_SIZE = 15;
export const MAX_BULK_LINKS = 200;
export const CONFIRM_TOKEN_TTL_HOURS = 48;
export const MAX_ROSTER_REMINDERS = 3;
export const APPROVAL_TASK_DUE_DAYS = 7;

export type DocumentationTypeValue = (typeof DOCUMENTATION_TYPES)[number];
export type ClassificationValue =
  (typeof DOCUMENTATION_CLASSIFICATIONS)[number];
export type ReviewCycle = (typeof REVIEW_CYCLES)[number];
export type RevisionStatusValue = (typeof REVISION_STATUSES)[number];

/** Revision statuses that count as "open" (at most one per document). */
export const OPEN_REVISION_STATUSES: RevisionStatusValue[] = [
  'DRAFT',
  'IN_REVIEW',
  'CHANGE_REQUESTED',
  'VALIDATED',
];

/** Statuses a Member (without any assignment) may read. */
export const MEMBER_VISIBLE_STATUSES: RevisionStatusValue[] = [
  'PUBLISHED',
  'DEPRECATED',
];

/** Classification ceilings per access mode (spec 7.1). */
export const OPEN_LINK_CLASSIFICATIONS: ClassificationValue[] = [
  'PUBLIC',
  'INTERNAL',
];
export const ROSTER_LINK_CLASSIFICATIONS: ClassificationValue[] = [
  'PUBLIC',
  'INTERNAL',
  'CONFIDENTIAL',
];
