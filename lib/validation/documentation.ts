import { z } from 'zod';
import {
  DOCUMENTATION_CLASSIFICATIONS,
  DOCUMENTATION_LOCALES,
  DOCUMENTATION_TYPES,
  MAX_BULK_LINKS,
  REVIEW_CYCLES,
} from '@/lib/documentation/constants';

const title = z.string().trim().min(1, 'Title is required').max(200);
const content = z.string().max(500_000);

export const createDocumentationSchema = z.object({
  title,
  templateKey: z.string().max(80).optional(),
  type: z.enum(DOCUMENTATION_TYPES).optional(),
  classification: z.enum(DOCUMENTATION_CLASSIFICATIONS).optional(),
  language: z.enum(DOCUMENTATION_LOCALES).optional(),
  content: content.optional(),
  reviewCycle: z.enum(REVIEW_CYCLES).nullable().optional(),
});

export const updateDocumentationSchema = z
  .object({
    type: z.enum(DOCUMENTATION_TYPES),
    classification: z.enum(DOCUMENTATION_CLASSIFICATIONS),
    language: z.enum(DOCUMENTATION_LOCALES),
    visibility: z.enum(['PRIVATE', 'PUBLIC']),
    ownerId: z.string().uuid().nullable(),
    reviewCycle: z.enum(REVIEW_CYCLES).nullable(),
    reviewDate: z.string().datetime().nullable(),
    notifyOnMinor: z.boolean(),
    noticeAudience: z.enum(['ALL', 'ASSIGNEES']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const createRevisionSchema = z.object({
  title,
  content,
  changelog: z.string().max(5000).default(''),
  kind: z.enum(['MINOR', 'MAJOR']).default('MINOR'),
  baseVersionNumber: z.number().int().positive().optional(),
});

export const submitRevisionSchema = z.object({
  changelog: z.string().max(5000).optional(),
});

export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    comment: z.string().max(5000).default(''),
  })
  .refine((v) => v.decision === 'APPROVED' || v.comment.trim().length > 0, {
    message: 'A comment is required when requesting changes',
    path: ['comment'],
  });

export const publishRevisionSchema = z.object({
  confirm: z.literal(true).optional(),
});

export const approversSchema = z.object({
  approverIds: z.array(z.string().uuid()).max(50),
  auditorIds: z.array(z.string().uuid()).max(50).default([]),
});

export const linkTasksSchema = z.object({
  taskNumbers: z.array(z.number().int().positive()).min(1).max(MAX_BULK_LINKS),
});
export const unlinkTaskSchema = z.object({
  taskNumber: z.number().int().positive(),
});
export const linkDocsSchema = z.object({
  docIds: z.array(z.string().uuid()).min(1).max(MAX_BULK_LINKS),
});
export const unlinkDocSchema = z.object({ docId: z.string().uuid() });

export const shareLinkSchema = z.object({
  mode: z.enum(['OPEN', 'ROSTER']),
  revisionId: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const revokeShareLinkSchema = z.object({
  shareLinkId: z.string().uuid(),
  confirm: z.literal(true).optional(),
});

export const addRecipientSchema = z.object({
  shareLinkId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email().max(254),
});

export const importRecipientsSchema = z.object({
  shareLinkId: z.string().uuid(),
  csv: z.string().min(1).max(500_000),
  /** false = validation preview only (roster import step 2). */
  commit: z.boolean().default(false),
});

export const sendInvitationsSchema = z.object({
  shareLinkId: z.string().uuid(),
  confirm: z.literal(true).optional(),
});

export const requestAcknowledgementSchema = z.object({
  token: z.string().min(32).max(128),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email().max(254),
  consent: z.literal(true),
  locale: z.string().max(10).optional(),
});

export const confirmAcknowledgementSchema = z.object({
  confirmToken: z.string().min(32).max(128),
});

export const rosterConfirmSchema = z.object({
  token: z.string().min(32).max(128),
  consent: z.literal(true),
  locale: z.string().max(10).optional(),
});

export const completeReviewSchema = z.object({
  outcome: z.enum(['NO_CHANGE', 'CHANGE_NEEDED']),
  note: z.string().max(5000).default(''),
  taskId: z.number().int().positive().optional(),
});

export const reviewCycleSchema = z.object({
  reviewCycle: z.enum(REVIEW_CYCLES).nullable(),
  reviewDate: z.string().datetime().nullable().optional(),
});

export const controlsSchema = z.object({
  controls: z
    .array(
      z.object({
        framework: z.string().min(1).max(80),
        controlId: z.string().min(1).max(80),
      })
    )
    .max(500),
});

export const settingsSchema = z
  .object({
    requireMinorApproval: z.boolean(),
    segregationOfDuties: z.boolean(),
    retentionYears: z.number().int().min(0).max(30),
  })
  .partial();

export const exportQuerySchema = z.object({
  revisionId: z.string().uuid().optional(),
  format: z.enum(['pdf', 'docx', 'odt', 'md', 'html']),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  visibility: z.enum(['PRIVATE', 'PUBLIC']).optional(),
  type: z.enum(DOCUMENTATION_TYPES).optional(),
  classification: z.enum(DOCUMENTATION_CLASSIFICATIONS).optional(),
  ownerId: z.string().uuid().optional(),
  search: z.string().max(200).optional(),
  overdue: z.coerce.boolean().optional(),
});
