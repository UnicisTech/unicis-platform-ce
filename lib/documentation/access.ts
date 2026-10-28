import type { Prisma } from '@/generated/client';

/**
 * Who may see which document, and which documents ask for acknowledgement.
 *
 * - Every type, reports included: Members see published documents classified
 *   Public or Internal. Confidential documents are hidden from Members.
 *   Restricted documents are for Owner and Admin only, not even Auditors.
 * - Only policies, procedures and processes are acknowledged.
 *
 * An assigned approver may open the document they must review (except
 * Restricted ones, which only Owner and Admin can be assigned to).
 */
export const ACKNOWLEDGEABLE_TYPES = [
  'POLICY',
  'PROCEDURE',
  'PROCESS',
] as const;

export const requiresAcknowledgement = (type: string) =>
  (ACKNOWLEDGEABLE_TYPES as readonly string[]).includes(type);

type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR';

/** Roles that may read a document of this type and classification (published). */
export const rolesThatCanRead = (doc: {
  type: string;
  classification: string;
}): Role[] => {
  if (doc.classification === 'RESTRICTED') return ['OWNER', 'ADMIN'];
  if (doc.classification === 'CONFIDENTIAL') {
    return ['OWNER', 'ADMIN', 'AUDITOR'];
  }
  return ['OWNER', 'ADMIN', 'AUDITOR', 'MEMBER'];
};

/** Roles expected to acknowledge a document (Auditors never do). */
export const rolesThatAcknowledge = (doc: {
  type: string;
  classification: string;
}): Role[] =>
  requiresAcknowledgement(doc.type)
    ? rolesThatCanRead(doc).filter((r) => r !== 'AUDITOR')
    : [];

export const documentVisibilityWhere = (args: {
  teamId: string;
  role: Role;
  userId: string;
}): Prisma.DocumentationWhereInput => {
  const base: Prisma.DocumentationWhereInput = { teamId: args.teamId };
  if (args.role === 'OWNER' || args.role === 'ADMIN') return base;
  if (args.role === 'AUDITOR') {
    return { ...base, classification: { not: 'RESTRICTED' } };
  }
  return {
    ...base,
    OR: [
      {
        status: 'PUBLISHED',
        classification: { in: ['PUBLIC', 'INTERNAL'] },
      },
      {
        approvers: { some: { userId: args.userId, role: 'APPROVER' } },
        classification: { not: 'RESTRICTED' },
      },
    ],
  };
};
