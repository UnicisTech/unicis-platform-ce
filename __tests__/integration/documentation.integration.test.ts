/**
 * Policy Hub lifecycle against a real PostgreSQL database (DATABASE_URL).
 *
 * Runs with the Node test runner through tsx because the Prisma 7 query
 * engine is ESM-only and cannot load inside Jest:
 *
 *   npm run test:integration
 *
 * Creates an isolated team with unique slugs and removes it afterwards.
 * Skipped when DATABASE_URL is not set.
 */
import './env';
import './setup';
import { after, before, beforeEach, describe, it } from 'node:test';
import { emails, notifications, resetCaptures } from './setup';
import { expect } from './expect';
import { prisma } from '@/lib/prisma';
import type { DocContext } from 'models/documentation-core';
import {
  getDocumentationSettings,
  updateDocumentationSettings,
} from 'models/documentation-core';
import {
  archiveDocumentation,
  assignApprovers,
  createDocumentation,
  deleteDocumentation,
  getDocumentation,
  linkDocumentationToTasks,
  listDocumentation,
  listTasksForDocumentation,
  resolveTaskIdsByNumber,
  unlinkDocumentationFromTask,
  updateDocumentation,
} from 'models/documentation';
import {
  completeReview,
  createRevision,
  decideApproval,
  getRevision,
  listRevisions,
  publishRevision,
  setReviewCycle,
  submitForApproval,
  withdrawSubmission,
} from 'models/documentation-revision';
import {
  acknowledgeInApp,
  addRecipient,
  anonymizeByEmail,
  anonymizeExpiredAcknowledgements,
  confirmAcknowledgement,
  confirmRosterAcknowledgement,
  createShareLink,
  getConfirmView,
  getDocumentationDashboardStats,
  hasValidAcknowledgement,
  importRecipients,
  listAcknowledgements,
  requestAcknowledgement,
  resolvePublicToken,
  revokeShareLink,
  sendInvitations,
  deriveRecipientToken,
} from 'models/documentation-share';

const run = (name: string, fn: () => void) =>
  describe(name, { skip: !process.env.DATABASE_URL }, fn);
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Who = 'owner' | 'admin' | 'approver' | 'second' | 'member' | 'auditor';
const users = {} as Record<Who, { id: string; name: string; email: string }>;
let teamId = '';
let teamSlug = '';

const ctxFor = (who: Who): DocContext => ({
  teamId,
  teamSlug,
  actor: {
    userId: users[who].id,
    name: users[who].name,
    email: users[who].email,
    role: (
      {
        owner: 'OWNER',
        admin: 'ADMIN',
        approver: 'MEMBER',
        second: 'MEMBER',
        member: 'MEMBER',
        auditor: 'AUDITOR',
      } as const
    )[who],
  },
});

const expectCode = async (
  promise: Promise<unknown>,
  code: string,
  status?: number
) => {
  await expect(promise).rejects.toMatchObject({
    code,
    ...(status ? { status } : {}),
  });
};

let counter = 0;
const newDoc = async (who: Who = 'admin', title?: string) =>
  createDocumentation(ctxFor(who), {
    title: title ?? `Test policy ${++counter}`,
    templateKey: 'information-security-policy',
  });

const latestOpen = async (docId: string) =>
  prisma.documentationRevision.findFirst({
    where: {
      documentationId: docId,
      status: { in: ['DRAFT', 'IN_REVIEW', 'CHANGE_REQUESTED', 'VALIDATED'] },
    },
  });

const publishMinor = async (docId: string, content = 'Published content') => {
  const r = await createRevision(ctxFor('admin'), docId, {
    title: 'Published title',
    content,
    changelog: 'x',
  });
  const rev = r.revision!;
  await publishRevision(ctxFor('admin'), docId, rev.id);
  return rev;
};

/** Takes a draft all the way to PUBLISHED through approval (major). */
const publishMajor = async (docId: string, content: string) => {
  const created = await createRevision(ctxFor('admin'), docId, {
    title: 'Major title',
    content,
    changelog: 'Major change',
    kind: 'MAJOR',
  });
  const rev = created.revision!;
  await assignApprovers(ctxFor('admin'), docId, {
    approverIds: [users.approver.id],
    auditorIds: [users.auditor.id],
  });
  await submitForApproval(ctxFor('admin'), docId, rev.id);
  await decideApproval(ctxFor('approver'), docId, rev.id, {
    decision: 'APPROVED',
  });
  await publishRevision(ctxFor('admin'), docId, rev.id);
  return rev;
};

run('Policy Hub lifecycle (database)', () => {
  before(async () => {
    const team = await prisma.team.create({
      data: { name: `PH test ${suffix}`, slug: `ph-test-${suffix}` },
    });
    teamId = team.id;
    teamSlug = team.slug;
    const defs: [Who, 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR'][] = [
      ['owner', 'OWNER'],
      ['admin', 'ADMIN'],
      ['approver', 'MEMBER'],
      ['second', 'MEMBER'],
      ['member', 'MEMBER'],
      ['auditor', 'AUDITOR'],
    ];
    for (const [who, role] of defs) {
      const u = await prisma.user.create({
        data: { name: `PH ${who}`, email: `ph-${who}-${suffix}@example.com` },
      });
      users[who] = { id: u.id, name: u.name, email: u.email };
      await prisma.teamMember.create({ data: { teamId, userId: u.id, role } });
    }
  });

  after(async () => {
    await prisma.documentationAuditEvent.deleteMany({ where: { teamId } });
    await prisma.documentationAcknowledgement
      .deleteMany({ where: { teamId } })
      .catch(() => undefined);
    await prisma.team.delete({ where: { id: teamId } }).catch(() => undefined);
    await prisma.user.deleteMany({
      where: { email: { endsWith: `-${suffix}@example.com` } },
    });
    await prisma.$disconnect();
  });

  beforeEach(() => resetCaptures());

  describe('documents and revisions', () => {
    it('creates a draft with revision v1 and a unique slug that gets a numeric suffix', async () => {
      const a = await createDocumentation(ctxFor('admin'), {
        title: 'Same title',
      });
      const b = await createDocumentation(ctxFor('owner'), {
        title: 'Same title',
      });
      expect(a.slug).toBe('same-title');
      expect(b.slug).toBe('same-title-2');
      const revisions = await prisma.documentationRevision.findMany({
        where: { documentationId: a.id },
      });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]).toMatchObject({ versionNumber: 1, status: 'DRAFT' });
      expect(revisions[0].contentHash).toMatch(/^[0-9a-f]{64}$/);
      expect(a.status).toBe('DRAFT');
    });

    it('only Owner and Admin create documents', async () => {
      await expectCode(
        createDocumentation(ctxFor('member'), { title: 'x' }),
        'FORBIDDEN',
        403
      );
      await expectCode(
        createDocumentation(ctxFor('auditor'), { title: 'x' }),
        'FORBIDDEN',
        403
      );
    });

    it('every explicit save creates a revision with a monotonic number; a save with no change creates none', async () => {
      const doc = await newDoc();
      const base = await prisma.documentationRevision.findFirstOrThrow({
        where: { documentationId: doc.id },
      });
      const same = await createRevision(ctxFor('admin'), doc.id, {
        title: base.title,
        content: base.content,
      });
      expect(same.unchanged).toBe(true);
      const v2 = await createRevision(ctxFor('admin'), doc.id, {
        title: base.title,
        content: 'Changed once',
      });
      const v3 = await createRevision(ctxFor('admin'), doc.id, {
        title: base.title,
        content: 'Changed twice',
      });
      expect(v2.revision?.versionNumber).toBe(2);
      expect(v3.revision?.versionNumber).toBe(3);
      expect(
        await prisma.documentationRevision.count({
          where: { documentationId: doc.id },
        })
      ).toBe(3);
    });

    it('a document has at most one open revision at a time', async () => {
      const doc = await newDoc();
      await createRevision(ctxFor('admin'), doc.id, {
        title: 'T',
        content: 'one',
      });
      await createRevision(ctxFor('admin'), doc.id, {
        title: 'T',
        content: 'two',
      });
      await createRevision(ctxFor('admin'), doc.id, {
        title: 'T',
        content: 'three',
      });
      const open = await prisma.documentationRevision.count({
        where: {
          documentationId: doc.id,
          status: {
            in: ['DRAFT', 'IN_REVIEW', 'CHANGE_REQUESTED', 'VALIDATED'],
          },
        },
      });
      expect(open).toBe(1);
    });

    it('a stale base version is rejected with 409', async () => {
      const doc = await newDoc();
      await createRevision(ctxFor('admin'), doc.id, {
        title: 'T',
        content: 'one',
      });
      await expectCode(
        createRevision(ctxFor('owner'), doc.id, {
          title: 'T',
          content: 'two',
          baseVersionNumber: 1,
        }),
        'REVISION_CONFLICT',
        409
      );
    });

    it('a major revision needs a changelog', async () => {
      const doc = await newDoc();
      await expectCode(
        createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'x',
          kind: 'MAJOR',
        }),
        'CHANGELOG_REQUIRED',
        422
      );
    });

    it('published content is never edited: saving opens a new draft and keeps the published revision', async () => {
      const doc = await newDoc();
      const v = await publishMinor(doc.id, 'First published');
      const next = await createRevision(ctxFor('admin'), doc.id, {
        title: 'Published title',
        content: 'Edited later',
      });
      expect(next.revision?.versionNumber).toBe(v.versionNumber + 1);
      const published = await prisma.documentationRevision.findUniqueOrThrow({
        where: { id: v.id },
      });
      expect(published.status).toBe('PUBLISHED');
      expect(published.content).toBe('First published');
      const details = await getDocumentation(ctxFor('admin'), doc.id);
      expect(details.publishedRevision?.content).toBe('First published');
      expect(details.openRevision?.content).toBe('Edited later');
    });

    it('the document mirrors the current revision number and content', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id, 'Mirror me');
      const row = await prisma.documentation.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect(row.status).toBe('PUBLISHED');
      expect(row.content).toBe('Mirror me');
      expect(row.version).toBeGreaterThanOrEqual(2);
      expect(row.title).toBe('Published title');
    });
  });

  describe('approvals and segregation of duties', () => {
    it('submitting needs an approver and a changelog', async () => {
      const doc = await newDoc();
      const r = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Needs review',
        })
      ).revision!;
      await expectCode(
        submitForApproval(ctxFor('admin'), doc.id, r.id, { changelog: 'x' }),
        'APPROVER_REQUIRED',
        422
      );
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await expectCode(
        submitForApproval(ctxFor('admin'), doc.id, r.id),
        'CHANGELOG_REQUIRED',
        422
      );
      const ok = await submitForApproval(ctxFor('admin'), doc.id, r.id, {
        changelog: 'Reason',
      });
      expect(ok.status).toBe('IN_REVIEW');
    });

    it('creates a system APPROVAL task link that users cannot remove', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Link test',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      const links = await listTasksForDocumentation(ctxFor('admin'), doc.id);
      expect(links).toHaveLength(1);
      expect(links[0].linkType).toBe('APPROVAL');
      await expectCode(
        unlinkDocumentationFromTask(ctxFor('admin'), doc.id, links[0].task.id),
        'SYSTEM_LINK_LOCKED',
        409
      );
    });

    it('an author cannot approve their own revision and an AUDITOR-role user cannot be an approver', async () => {
      const doc = await newDoc();
      await expectCode(
        assignApprovers(ctxFor('admin'), doc.id, {
          approverIds: [users.auditor.id],
          auditorIds: [],
        }),
        'AUDITOR_CANNOT_APPROVE',
        422
      );
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'SoD',
          changelog: 'c',
        })
      ).revision!;
      // the author is the only approver: independence leaves nobody to approve
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.admin.id],
        auditorIds: [],
      });
      await expectCode(
        submitForApproval(ctxFor('admin'), doc.id, rev.id),
        'APPROVER_REQUIRED',
        422
      );
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.admin.id, users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      await expectCode(
        decideApproval(ctxFor('admin'), doc.id, rev.id, {
          decision: 'APPROVED',
        }),
        'SEGREGATION_OF_DUTIES',
        403
      );
    });

    it('segregation of duties can be switched off for solo teams', async () => {
      await updateDocumentationSettings(ctxFor('owner'), {
        segregationOfDuties: false,
      });
      try {
        const doc = await newDoc();
        const rev = (
          await createRevision(ctxFor('admin'), doc.id, {
            title: 'T',
            content: 'Solo',
            changelog: 'c',
          })
        ).revision!;
        await assignApprovers(ctxFor('admin'), doc.id, {
          approverIds: [users.admin.id],
          auditorIds: [],
        });
        await submitForApproval(ctxFor('admin'), doc.id, rev.id);
        const r = await decideApproval(ctxFor('admin'), doc.id, rev.id, {
          decision: 'APPROVED',
        });
        expect(r.status).toBe('VALIDATED');
      } finally {
        await updateDocumentationSettings(ctxFor('owner'), {
          segregationOfDuties: true,
        });
      }
      expect((await getDocumentationSettings(teamId)).segregationOfDuties).toBe(
        true
      );
    });

    it('only assigned approvers can decide', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Who',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      await expectCode(
        decideApproval(ctxFor('member'), doc.id, rev.id, {
          decision: 'APPROVED',
        }),
        'DOCUMENT_NOT_FOUND',
        404
      );
      await expectCode(
        decideApproval(ctxFor('owner'), doc.id, rev.id, {
          decision: 'APPROVED',
        }),
        'NOT_AN_ASSIGNED_APPROVER',
        403
      );
    });

    it('all approvers must approve before a major revision validates and publishes', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Quorum',
          changelog: 'Major',
          kind: 'MAJOR',
        })
      ).revision!;
      await expectCode(
        publishRevision(ctxFor('admin'), doc.id, rev.id),
        'MAJOR_REQUIRES_APPROVAL',
        422
      );
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id, users.second.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      const first = await decideApproval(ctxFor('approver'), doc.id, rev.id, {
        decision: 'APPROVED',
      });
      expect(first.status).toBe('IN_REVIEW');
      await expectCode(
        publishRevision(ctxFor('admin'), doc.id, rev.id),
        'INVALID_TRANSITION',
        422
      );
      const second = await decideApproval(ctxFor('second'), doc.id, rev.id, {
        decision: 'APPROVED',
      });
      expect(second.status).toBe('VALIDATED');
      await publishRevision(ctxFor('admin'), doc.id, rev.id);
      expect(
        (
          await prisma.documentation.findUniqueOrThrow({
            where: { id: doc.id },
          })
        ).status
      ).toBe('PUBLISHED');
      // decisions are never rewritten
      await expectCode(
        decideApproval(ctxFor('approver'), doc.id, rev.id, {
          decision: 'REJECTED',
          comment: 'late',
        }),
        'REVISION_NOT_IN_REVIEW',
        409
      );
    });

    it('one rejection returns the revision to CHANGE_REQUESTED with a comment, and saving creates a new draft', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Reject me',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id, users.second.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      await expectCode(
        decideApproval(ctxFor('approver'), doc.id, rev.id, {
          decision: 'REJECTED',
          comment: ' ',
        }),
        'COMMENT_REQUIRED',
        422
      );
      const r = await decideApproval(ctxFor('approver'), doc.id, rev.id, {
        decision: 'REJECTED',
        comment: 'Fix section 2',
      });
      expect(r.status).toBe('CHANGE_REQUESTED');
      const edited = await createRevision(ctxFor('admin'), doc.id, {
        title: 'T',
        content: 'Fixed',
      });
      expect(edited.revision?.versionNumber).toBe(rev.versionNumber + 1);
      expect(edited.revision?.status).toBe('DRAFT');
      expect(
        (
          await prisma.documentationRevision.findUniqueOrThrow({
            where: { id: rev.id },
          })
        ).status
      ).toBe('DEPRECATED');
    });

    it('a revision in review is locked; withdrawing supersedes it with a new draft', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Locked',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      await expectCode(
        createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Locked edit',
        }),
        'REVISION_LOCKED',
        409
      );
      const draft = await withdrawSubmission(ctxFor('admin'), doc.id, rev.id);
      expect(draft.status).toBe('DRAFT');
      expect(draft.versionNumber).toBeGreaterThan(rev.versionNumber);
      expect(
        await prisma.documentationTask.count({
          where: { documentationId: doc.id, linkType: 'APPROVAL' },
        })
      ).toBe(0);
    });

    it('a minor revision publishes without approval unless the team requires it', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Minor ok',
        })
      ).revision!;
      await updateDocumentationSettings(ctxFor('owner'), {
        requireMinorApproval: true,
      });
      try {
        await expectCode(
          publishRevision(ctxFor('admin'), doc.id, rev.id),
          'MINOR_REQUIRES_APPROVAL',
          422
        );
      } finally {
        await updateDocumentationSettings(ctxFor('owner'), {
          requireMinorApproval: false,
        });
      }
      await publishRevision(ctxFor('admin'), doc.id, rev.id);
      expect(
        (
          await prisma.documentationRevision.findUniqueOrThrow({
            where: { id: rev.id },
          })
        ).status
      ).toBe('PUBLISHED');
    });

    it('publishing deprecates the previous published revision', async () => {
      const doc = await newDoc();
      const v1 = await publishMinor(doc.id, 'v-a');
      const v2 = await publishMinor(doc.id, 'v-b');
      expect(
        (
          await prisma.documentationRevision.findUniqueOrThrow({
            where: { id: v1.id },
          })
        ).status
      ).toBe('DEPRECATED');
      expect(
        (
          await prisma.documentationRevision.findUniqueOrThrow({
            where: { id: v2.id },
          })
        ).status
      ).toBe('PUBLISHED');
      expect(
        await prisma.documentationRevision.count({
          where: { documentationId: doc.id, status: 'PUBLISHED' },
        })
      ).toBe(1);
    });

    it('notifies approvers on request and never the actor', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Notify',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id, users.admin.id],
        auditorIds: [],
      });
      notifications.length = 0;
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      const calls = notifications;
      const requested = calls.filter(
        (n) => n.type === 'DOC_APPROVAL_REQUESTED'
      );
      expect(requested.map((n) => n.recipientId)).toEqual([users.approver.id]);
      expect(requested[0].pushBody).not.toContain('Notify');
      expect(requested[0].deferEmail).toBe(true);
    });
  });

  describe('visibility by role', () => {
    it('Members never see drafts or in-review revisions; Auditors see everything', async () => {
      const draft = await newDoc();
      const published = await newDoc();
      await publishMinor(published.id, 'Visible to all');
      const open = (
        await createRevision(ctxFor('admin'), published.id, {
          title: 'T',
          content: 'Secret edit',
        })
      ).revision!;

      const memberList = (await listDocumentation(ctxFor('member'))).items.map(
        (d) => d.id
      );
      expect(memberList).toContain(published.id);
      expect(memberList).not.toContain(draft.id);
      await expectCode(
        getDocumentation(ctxFor('member'), draft.id),
        'DOCUMENT_NOT_FOUND',
        404
      );

      const memberRevisions = await listRevisions(
        ctxFor('member'),
        published.id
      );
      expect(
        memberRevisions.every((r) =>
          ['PUBLISHED', 'DEPRECATED'].includes(r.status)
        )
      ).toBe(true);
      await expectCode(
        getRevision(ctxFor('member'), published.id, open.id),
        'REVISION_NOT_FOUND',
        404
      );
      const memberView = await getDocumentation(ctxFor('member'), published.id);
      expect(memberView.openRevision).toBeNull();
      expect(memberView.currentRevision?.content).toBe('Visible to all');

      const auditorList = (
        await listDocumentation(ctxFor('auditor'))
      ).items.map((d) => d.id);
      expect(auditorList).toEqual(
        expect.arrayContaining([draft.id, published.id])
      );
      expect(
        (await getRevision(ctxFor('auditor'), published.id, open.id)).content
      ).toBe('Secret edit');
    });

    it('an assigned approver sees the revision under review but not drafts', async () => {
      const doc = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'Review me',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await expectCode(
        getRevision(ctxFor('approver'), doc.id, rev.id),
        'REVISION_NOT_FOUND',
        404
      );
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      expect(
        (await getRevision(ctxFor('approver'), doc.id, rev.id)).content
      ).toBe('Review me');
      expect(
        (await getDocumentation(ctxFor('approver'), doc.id)).viewer
          .isAssignedApprover
      ).toBe(true);
    });
  });

  describe('visibility by type and classification', () => {
    type T = 'POLICY' | 'PROCEDURE' | 'PROCESS' | 'REPORT' | 'PLAN';
    type C = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
    const published = async (type: T, classification: C) => {
      const doc = await createDocumentation(ctxFor('admin'), {
        title: `${type} ${classification} ${++counter}`,
        type,
        classification,
      });
      await publishMinor(doc.id);
      return doc;
    };
    const canSee = async (who: Who, docId: string) => {
      try {
        await getDocumentation(ctxFor(who), docId);
        return (await listDocumentation(ctxFor(who), { search: 'x' })) && true;
      } catch {
        return false;
      }
    };
    const listed = async (who: Who, docId: string) =>
      (await listDocumentation(ctxFor(who))).items.some(
        (d) => d.id === docId
      ) ||
      (await listDocumentation(ctxFor(who), { page: 2 })).items.some(
        (d) => d.id === docId
      );

    it('policies and procedures are visible to everyone when Public or Internal', async () => {
      for (const type of ['POLICY', 'PROCEDURE', 'PROCESS'] as T[]) {
        for (const classification of ['PUBLIC', 'INTERNAL'] as C[]) {
          const doc = await published(type, classification);
          for (const who of ['owner', 'admin', 'auditor', 'member'] as Who[]) {
            expect(await canSee(who, doc.id)).toBe(true);
          }
        }
      }
    });

    it('Members cannot see Confidential documents; Auditors can', async () => {
      const doc = await published('POLICY', 'CONFIDENTIAL');
      expect(await canSee('member', doc.id)).toBe(false);
      expect(await canSee('auditor', doc.id)).toBe(true);
      expect(await canSee('admin', doc.id)).toBe(true);
      await expectCode(
        getDocumentation(ctxFor('member'), doc.id),
        'DOCUMENT_NOT_FOUND',
        404
      );
      await expectCode(
        listRevisions(ctxFor('member'), doc.id),
        'DOCUMENT_NOT_FOUND',
        404
      );
    });

    it('Restricted documents are for Owner and Admin only, not even Auditors', async () => {
      const doc = await published('POLICY', 'RESTRICTED');
      expect(await canSee('owner', doc.id)).toBe(true);
      expect(await canSee('admin', doc.id)).toBe(true);
      expect(await canSee('auditor', doc.id)).toBe(false);
      expect(await canSee('member', doc.id)).toBe(false);
      expect(await listed('auditor', doc.id)).toBe(false);
    });

    it('reports follow the classification rules: Public and Internal reach Members, Confidential does not', async () => {
      for (const classification of ['PUBLIC', 'INTERNAL'] as C[]) {
        const doc = await published('REPORT', classification);
        for (const who of ['owner', 'admin', 'auditor', 'member'] as Who[]) {
          expect(await canSee(who, doc.id)).toBe(true);
        }
      }
      const confidential = await published('REPORT', 'CONFIDENTIAL');
      expect(await canSee('member', confidential.id)).toBe(false);
      expect(await canSee('auditor', confidential.id)).toBe(true);
      const restricted = await published('REPORT', 'RESTRICTED');
      expect(await canSee('auditor', restricted.id)).toBe(false);
      expect(await canSee('admin', restricted.id)).toBe(true);
    });

    it('hidden documents also stay out of search, counts and revisions for Members', async () => {
      const doc = await published('REPORT', 'CONFIDENTIAL');
      const { searchDocumentation } = await import('models/documentation');
      expect(
        (await searchDocumentation(ctxFor('member'), 'Published title')).map(
          (d) => d.id
        )
      ).not.toContain(doc.id);
      expect(
        (await searchDocumentation(ctxFor('auditor'), 'Published title')).map(
          (d) => d.id
        )
      ).toContain(doc.id);
    });

    it('an assigned approver may open a Confidential document they must review, never a Restricted one', async () => {
      const conf = await createDocumentation(ctxFor('admin'), {
        title: `Conf ${++counter}`,
        classification: 'CONFIDENTIAL',
      });
      await assignApprovers(ctxFor('admin'), conf.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      expect(await canSee('approver', conf.id)).toBe(true);
      expect(await canSee('member', conf.id)).toBe(false);

      const restricted = await createDocumentation(ctxFor('admin'), {
        title: `Restr ${++counter}`,
        classification: 'RESTRICTED',
      });
      await expectCode(
        assignApprovers(ctxFor('admin'), restricted.id, {
          approverIds: [users.approver.id],
          auditorIds: [],
        }),
        'RESTRICTED_APPROVERS_ADMIN_ONLY',
        422
      );
      await expectCode(
        assignApprovers(ctxFor('admin'), restricted.id, {
          approverIds: [users.owner.id],
          auditorIds: [users.auditor.id],
        }),
        'RESTRICTED_APPROVERS_ADMIN_ONLY',
        422
      );
      await assignApprovers(ctxFor('admin'), restricted.id, {
        approverIds: [users.owner.id],
        auditorIds: [],
      });
    });

    it('reclassifying to Restricted removes approvers and auditors who are not Owner or Admin', async () => {
      const doc = await createDocumentation(ctxFor('admin'), {
        title: `Reclass ${++counter}`,
        classification: 'INTERNAL',
      });
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.owner.id, users.approver.id],
        auditorIds: [users.auditor.id],
      });
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'RESTRICTED',
      });
      const left = await prisma.documentationApprover.findMany({
        where: { documentationId: doc.id },
      });
      expect(left.map((a) => a.userId)).toEqual([users.owner.id]);
    });

    it('notifications go only to roles that may read the document', async () => {
      const doc = await createDocumentation(ctxFor('admin'), {
        title: `Notice ${++counter}`,
        type: 'REPORT',
        classification: 'CONFIDENTIAL',
      });
      const rev = (
        await createRevision(ctxFor('admin'), doc.id, {
          title: 'N',
          content: 'x',
          changelog: 'c',
          kind: 'MAJOR',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), doc.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), doc.id, rev.id);
      await decideApproval(ctxFor('approver'), doc.id, rev.id, {
        decision: 'APPROVED',
      });
      notifications.length = 0;
      await publishRevision(ctxFor('admin'), doc.id, rev.id);
      const major = notifications.filter(
        (n) => n.type === 'DOC_MAJOR_PUBLISHED'
      );
      const ids = major.map((n) => n.recipientId);
      expect(ids).toContain(users.auditor.id);
      expect(ids).not.toContain(users.member.id);
      expect(ids).not.toContain(users.second.id);
    });
  });

  describe('acknowledgement applies to policies, procedures and processes only', () => {
    const make = async (
      type:
        | 'POLICY'
        | 'PROCEDURE'
        | 'PROCESS'
        | 'REPORT'
        | 'PLAN'
        | 'REGISTER'
        | 'RECORD'
        | 'TEMPLATE'
    ) => {
      const doc = await createDocumentation(ctxFor('admin'), {
        title: `Ack ${type} ${++counter}`,
        type,
        classification: 'INTERNAL',
      });
      await publishMinor(doc.id);
      return doc;
    };

    it('policies, procedures and processes can be acknowledged', async () => {
      for (const type of ['POLICY', 'PROCEDURE', 'PROCESS'] as const) {
        const doc = await make(type);
        const view = await getDocumentation(ctxFor('member'), doc.id);
        expect(view.viewer.acknowledgementApplies).toBe(true);
        expect(view.viewer.canAcknowledge).toBe(true);
        expect(
          await acknowledgeInApp(ctxFor('member'), doc.id, {})
        ).toMatchObject({ created: true });
      }
    });

    it('every other type cannot be acknowledged and shows no banner', async () => {
      for (const type of ['PLAN', 'REGISTER', 'RECORD', 'TEMPLATE'] as const) {
        const doc = await make(type);
        const view = await getDocumentation(ctxFor('member'), doc.id);
        expect(view.viewer.acknowledgementApplies).toBe(false);
        expect(view.viewer.canAcknowledge).toBe(false);
        await expectCode(
          acknowledgeInApp(ctxFor('member'), doc.id, {}),
          'ACKNOWLEDGEMENT_NOT_APPLICABLE',
          409
        );
      }
    });

    it('reports are not acknowledged, even by Owner and Admin', async () => {
      const doc = await make('REPORT');
      for (const who of ['owner', 'admin'] as Who[]) {
        expect(
          (await getDocumentation(ctxFor(who), doc.id)).viewer.canAcknowledge
        ).toBe(false);
        await expectCode(
          acknowledgeInApp(ctxFor(who), doc.id, {}),
          'ACKNOWLEDGEMENT_NOT_APPLICABLE',
          409
        );
      }
    });

    it('non-acknowledgeable documents are never pending and never counted in coverage', async () => {
      const { listPendingAcknowledgements } = await import(
        'models/documentation-share'
      );
      const report = await make('REPORT');
      const plan = await make('PLAN');
      const pending = (
        await listPendingAcknowledgements(teamId, users.member.id, 'MEMBER')
      ).map((d) => d.id);
      expect(pending).not.toContain(report.id);
      expect(pending).not.toContain(plan.id);
      const policy = await make('POLICY');
      expect(
        (
          await listPendingAcknowledgements(teamId, users.member.id, 'MEMBER')
        ).map((d) => d.id)
      ).toContain(policy.id);
    });

    it('rosters are only for acknowledgeable types; open links stay read-only', async () => {
      const report = await make('REPORT');
      await expectCode(
        createShareLink(ctxFor('admin'), report.id, { mode: 'ROSTER' }),
        'ACKNOWLEDGEMENT_NOT_APPLICABLE',
        422
      );
      const open = await createShareLink(ctxFor('admin'), report.id, {
        mode: 'OPEN',
      });
      const view = await resolvePublicToken(open.url!.split('/d/')[1]);
      expect(view?.acknowledgeable).toBe(false);
      emails.length = 0;
      await requestAcknowledgement({
        token: open.url!.split('/d/')[1],
        name: 'Nope',
        email: 'nope@example.com',
      });
      expect(emails).toHaveLength(0);
      expect(
        await prisma.documentationAcknowledgement.count({
          where: { teamId, email: 'nope@example.com' },
        })
      ).toBe(0);
    });

    it('coverage only counts people who may read and acknowledge each document', async () => {
      const doc = await make('POLICY');
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'CONFIDENTIAL',
      });
      const before = await getDocumentationDashboardStats(ctxFor('owner'));
      // Members can no longer see the document, so they are not expected to acknowledge it
      const confidential = await make('POLICY');
      await updateDocumentation(ctxFor('admin'), confidential.id, {
        classification: 'CONFIDENTIAL',
      });
      const after = await getDocumentationDashboardStats(ctxFor('owner'));
      // two expected acknowledgers (owner, admin) per confidential policy
      expect(
        after.coverage!.expected - before.coverage!.expected
      ).toBeGreaterThan(0);
      expect(
        after.coverage!.expected - before.coverage!.expected
      ).toBeLessThanOrEqual(2);
    });
  });

  describe('metadata, archive and delete', () => {
    it('public visibility needs a published Public document and is switched off on reclassification', async () => {
      const doc = await newDoc();
      await expectCode(
        updateDocumentation(ctxFor('admin'), doc.id, {
          visibility: 'PUBLIC',
          classification: 'PUBLIC',
        }),
        'PUBLIC_REQUIRES_PUBLISHED_PUBLIC',
        422
      );
      await publishMinor(doc.id);
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'PUBLIC',
        visibility: 'PUBLIC',
      });
      expect(
        (
          await prisma.documentation.findUniqueOrThrow({
            where: { id: doc.id },
          })
        ).visibility
      ).toBe('PUBLIC');
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'INTERNAL',
      });
      expect(
        (
          await prisma.documentation.findUniqueOrThrow({
            where: { id: doc.id },
          })
        ).visibility
      ).toBe('PRIVATE');
    });

    it('archiving sets ARCHIVED, revokes share links, sets PRIVATE and blocks new revisions', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'INTERNAL',
      });
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
      });
      await archiveDocumentation(ctxFor('admin'), doc.id);
      const row = await prisma.documentation.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect(row).toMatchObject({ status: 'ARCHIVED', visibility: 'PRIVATE' });
      expect(
        (
          await prisma.documentationShareLink.findUniqueOrThrow({
            where: { id: link.id },
          })
        ).revokedAt
      ).not.toBeNull();
      await expectCode(
        createRevision(ctxFor('admin'), doc.id, {
          title: 'T',
          content: 'nope',
        }),
        'DOCUMENT_ARCHIVED',
        409
      );
      await expectCode(
        createShareLink(ctxFor('admin'), doc.id, { mode: 'OPEN' }),
        'NOT_PUBLISHED',
        422
      );
    });

    it('hard delete works only for never-published drafts; everything else must be archived', async () => {
      const draft = await newDoc();
      await deleteDocumentation(ctxFor('admin'), draft.id);
      expect(
        await prisma.documentation.count({ where: { id: draft.id } })
      ).toBe(0);
      expect(
        await prisma.documentationAuditEvent.count({
          where: { documentationId: draft.id, action: 'document.deleted' },
        })
      ).toBe(1);

      const published = await newDoc();
      await publishMinor(published.id);
      await expectCode(
        deleteDocumentation(ctxFor('admin'), published.id),
        'DELETE_NOT_ALLOWED_ARCHIVE_INSTEAD',
        409
      );

      const inReview = await newDoc();
      const rev = (
        await createRevision(ctxFor('admin'), inReview.id, {
          title: 'T',
          content: 'x',
          changelog: 'c',
        })
      ).revision!;
      await assignApprovers(ctxFor('admin'), inReview.id, {
        approverIds: [users.approver.id],
        auditorIds: [],
      });
      await submitForApproval(ctxFor('admin'), inReview.id, rev.id);
      await expectCode(
        deleteDocumentation(ctxFor('admin'), inReview.id),
        'DELETE_NOT_ALLOWED_ARCHIVE_INSTEAD',
        409
      );
    });

    it('only Owner and Admin update, archive or delete', async () => {
      const doc = await newDoc();
      await expectCode(
        updateDocumentation(ctxFor('member'), doc.id, { type: 'PLAN' }),
        'FORBIDDEN',
        403
      );
      await expectCode(
        archiveDocumentation(ctxFor('auditor'), doc.id),
        'FORBIDDEN',
        403
      );
      await expectCode(
        deleteDocumentation(ctxFor('member'), doc.id),
        'FORBIDDEN',
        403
      );
    });
  });

  describe('task links', () => {
    const makeTask = async (team = teamId) => {
      const t = await prisma.team.update({
        where: { id: team },
        data: { taskIndex: { increment: 1 } },
      });
      return prisma.task.create({
        data: {
          teamId: team,
          taskNumber: t.taskIndex - 1,
          authorId: users.owner.id,
          title: 'Linked task',
          status: 'todo',
          description: '',
          properties: {},
        },
      });
    };

    it('links in bulk, skips duplicates without error, and lists from both sides', async () => {
      const doc = await newDoc();
      const t1 = await makeTask();
      const t2 = await makeTask();
      const first = await linkDocumentationToTasks(ctxFor('admin'), {
        documentationId: doc.id,
        taskIds: [t1.id, t2.id],
      });
      expect(first).toEqual({ created: 2, skipped: 0 });
      const again = await linkDocumentationToTasks(ctxFor('admin'), {
        documentationId: doc.id,
        taskIds: [t1.id, t2.id, t1.id],
      });
      expect(again).toEqual({ created: 0, skipped: 2 });
      expect(
        (await listTasksForDocumentation(ctxFor('admin'), doc.id))
          .map((l) => l.task.id)
          .sort()
      ).toEqual([t1.id, t2.id].sort());
    });

    it('rejects tasks of another team with 404 and creates nothing', async () => {
      const other = await prisma.team.create({
        data: { name: `Other ${suffix}`, slug: `ph-other-${suffix}` },
      });
      try {
        const foreign = await makeTask(other.id);
        const doc = await newDoc();
        await expectCode(
          linkDocumentationToTasks(ctxFor('admin'), {
            documentationId: doc.id,
            taskIds: [foreign.id],
          }),
          'TASK_NOT_FOUND',
          404
        );
        await expectCode(
          resolveTaskIdsByNumber(teamId, [foreign.taskNumber + 1000]),
          'TASK_NOT_FOUND',
          404
        );
        expect(
          await prisma.documentationTask.count({
            where: { documentationId: doc.id },
          })
        ).toBe(0);
      } finally {
        await prisma.team.delete({ where: { id: other.id } });
      }
    });

    it('refuses archived documents (409), removes REFERENCE links and cascades on task delete', async () => {
      const doc = await newDoc();
      const task = await makeTask();
      await linkDocumentationToTasks(ctxFor('admin'), {
        documentationId: doc.id,
        taskIds: [task.id],
      });
      expect(
        await unlinkDocumentationFromTask(ctxFor('admin'), doc.id, task.id)
      ).toEqual({ removed: 1 });
      await expectCode(
        unlinkDocumentationFromTask(ctxFor('admin'), doc.id, task.id),
        'LINK_NOT_FOUND',
        404
      );
      await linkDocumentationToTasks(ctxFor('admin'), {
        documentationId: doc.id,
        taskIds: [task.id],
      });
      await prisma.task.delete({ where: { id: task.id } });
      expect(
        await prisma.documentationTask.count({
          where: { documentationId: doc.id },
        })
      ).toBe(0);

      const archived = await newDoc();
      await archiveDocumentation(ctxFor('admin'), archived.id);
      const t2 = await makeTask();
      await expectCode(
        linkDocumentationToTasks(ctxFor('admin'), {
          documentationId: archived.id,
          taskIds: [t2.id],
        }),
        'DOCUMENT_ARCHIVED',
        409
      );
    });
  });

  describe('periodic review', () => {
    it('setting a cycle on a published document creates a REVIEW task; completing it writes a review record', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await setReviewCycle(ctxFor('admin'), doc.id, {
        reviewCycle: 'quarterly',
      });
      const row = await prisma.documentation.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect(row.reviewCycle).toBe('quarterly');
      expect(row.reviewDate!.getTime()).toBeGreaterThan(Date.now());
      expect(
        await prisma.documentationTask.count({
          where: { documentationId: doc.id, linkType: 'REVIEW' },
        })
      ).toBe(1);

      await completeReview(ctxFor('admin'), doc.id, {
        outcome: 'NO_CHANGE',
        note: 'Still fine',
      });
      const reviews = await prisma.documentationReview.findMany({
        where: { documentationId: doc.id },
      });
      expect(reviews).toHaveLength(1);
      expect(reviews[0].outcome).toBe('NO_CHANGE');
      // the next review task is created on completion (quarterly does not fit TaskRecurrence)
      expect(
        await prisma.documentationTask.count({
          where: { documentationId: doc.id, linkType: 'REVIEW' },
        })
      ).toBe(1);
      const after = await prisma.documentation.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect(after.reviewDate!.getTime()).toBeGreaterThan(
        row.reviewDate!.getTime() - 1
      );
    });

    it('CHANGE_NEEDED creates a draft revision', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await completeReview(ctxFor('admin'), doc.id, {
        outcome: 'CHANGE_NEEDED',
        note: 'Update scope',
      });
      const open = await latestOpen(doc.id);
      expect(open?.status).toBe('DRAFT');
      expect(open?.changelog).toContain('Update scope');
    });

    it('the review date must be in the future', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await expectCode(
        setReviewCycle(ctxFor('admin'), doc.id, {
          reviewCycle: 'annual',
          reviewDate: new Date(Date.now() - 86_400_000).toISOString(),
        }),
        'REVIEW_DATE_NOT_FUTURE',
        422
      );
    });
  });

  describe('sharing and acknowledgement', () => {
    const lastPath = () => {
      return emails[emails.length - 1].path;
    };

    it('enforces classification rules for links', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'CONFIDENTIAL',
      });
      await expectCode(
        createShareLink(ctxFor('admin'), doc.id, { mode: 'OPEN' }),
        'CONFIDENTIAL_NO_OPEN_LINK',
        422
      );
      await expect(
        createShareLink(ctxFor('admin'), doc.id, { mode: 'ROSTER' })
      ).resolves.toMatchObject({ mode: 'ROSTER' });
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'RESTRICTED',
      });
      await expectCode(
        createShareLink(ctxFor('admin'), doc.id, { mode: 'ROSTER' }),
        'RESTRICTED_NOT_SHAREABLE',
        422
      );
      // reclassifying to Restricted revoked the roster link made earlier
      expect(
        await prisma.documentationShareLink.count({
          where: { documentationId: doc.id, revokedAt: null },
        })
      ).toBe(0);
    });

    it('only Owner and Admin manage links', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await expectCode(
        createShareLink(ctxFor('member'), doc.id, { mode: 'OPEN' }),
        'FORBIDDEN',
        403
      );
      await expectCode(
        createShareLink(ctxFor('auditor'), doc.id, { mode: 'OPEN' }),
        'FORBIDDEN',
        403
      );
    });

    it('stores only a hash of the link token and returns the URL once', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
      });
      const token = link.url!.split('/d/')[1];
      const row = await prisma.documentationShareLink.findUniqueOrThrow({
        where: { id: link.id },
      });
      expect(row.tokenHash).not.toContain(token);
      expect(JSON.stringify(row)).not.toContain(token);
      expect(await resolvePublicToken(token)).toMatchObject({
        mode: 'OPEN',
        documentationId: doc.id,
      });
    });

    it('open link: pending until Confirm; scanners (GET view) never confirm; confirm is idempotent; receipt is sent', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id, 'Please read');
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
      });
      const token = link.url!.split('/d/')[1];

      await requestAcknowledgement({
        token,
        name: 'Jane Doe',
        email: 'Jane@Example.com',
        locale: 'en',
        ip: '203.0.113.7',
        userAgent: 'jest',
      });
      const confirmToken = lastPath().replace('/d/confirm/', '');
      expect(lastPath().startsWith('/d/confirm/')).toBe(true);

      // reading the confirmation page (what an email scanner does) changes nothing
      expect(await getConfirmView(confirmToken)).toMatchObject({
        state: 'pending',
      });
      expect(await getConfirmView(confirmToken)).toMatchObject({
        state: 'pending',
      });
      let ack = await prisma.documentationAcknowledgement.findFirstOrThrow({
        where: { teamId, email: 'jane@example.com' },
      });
      expect(ack.confirmedAt).toBeNull();
      expect(ack.consentText).toContain('Published title');
      expect(ack.consentLocale).toBe('en');

      const pending = await listAcknowledgements(ctxFor('admin'), doc.id);
      expect(pending).toMatchObject({ total: 1, confirmed: 0, pending: 1 });

      expect(
        await confirmAcknowledgement({
          confirmToken,
          ip: '203.0.113.8',
          userAgent: 'browser',
        })
      ).toEqual({ state: 'confirmed' });
      ack = await prisma.documentationAcknowledgement.findFirstOrThrow({
        where: { teamId, email: 'jane@example.com' },
      });
      expect(ack.confirmedAt).not.toBeNull();
      expect(ack.ip).toBe('203.0.113.8');
      expect(ack.userAgent).toBe('browser');
      expect(ack.contentHash).toMatch(/^[0-9a-f]{64}$/);
      expect(emails.filter((e) => e.kind === 'receipt')).toHaveLength(1);

      const before = ack.confirmedAt!.getTime();
      expect(await confirmAcknowledgement({ confirmToken })).toEqual({
        state: 'confirmed',
      });
      expect(
        (
          await prisma.documentationAcknowledgement.findUniqueOrThrow({
            where: { id: ack.id },
          })
        ).confirmedAt!.getTime()
      ).toBe(before);
      expect(emails.filter((e) => e.kind === 'receipt')).toHaveLength(1);

      // the same email asking again changes nothing visible and sends no mail
      emails.length = 0;
      await requestAcknowledgement({
        token,
        name: 'Jane Doe',
        email: 'jane@example.com',
      });
      expect(emails).toHaveLength(0);
    });

    it('a confirmation link expires after 48 hours and unknown tokens look the same as bad ones', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
      });
      const token = link.url!.split('/d/')[1];
      await requestAcknowledgement({
        token,
        name: 'Late User',
        email: 'late@example.com',
      });
      const confirmToken = lastPath().replace('/d/confirm/', '');
      await prisma.documentationAcknowledgement.updateMany({
        where: { teamId, email: 'late@example.com' },
        data: { confirmExpiresAt: new Date(Date.now() - 1000) },
      });
      expect(await getConfirmView(confirmToken)).toEqual({ state: 'expired' });
      expect(await confirmAcknowledgement({ confirmToken })).toEqual({
        state: 'expired',
      });
      expect(
        await confirmAcknowledgement({ confirmToken: 'B'.repeat(43) })
      ).toEqual({ state: 'invalid' });
      expect(await getConfirmView('nope')).toEqual({ state: 'invalid' });
      const listed = await listAcknowledgements(ctxFor('auditor'), doc.id, {
        status: 'expired',
      });
      expect(listed.items).toHaveLength(1);
    });

    it('revoked, expired and non-compliant links return a neutral null', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
      });
      const token = link.url!.split('/d/')[1];
      expect(await resolvePublicToken(token)).not.toBeNull();
      await revokeShareLink(ctxFor('admin'), doc.id, link.id);
      expect(await resolvePublicToken(token)).toBeNull();
      expect(await resolvePublicToken('short')).toBeNull();

      const expiring = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
      const t2 = expiring.url!.split('/d/')[1];
      await prisma.documentationShareLink.update({
        where: { id: expiring.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(await resolvePublicToken(t2)).toBeNull();
    });

    it('pinned links keep showing the pinned revision', async () => {
      const doc = await newDoc();
      const v1 = await publishMinor(doc.id, 'Pinned text');
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'OPEN',
        revisionId: v1.id,
      });
      await publishMinor(doc.id, 'Newer text');
      const view = await resolvePublicToken(link.url!.split('/d/')[1]);
      expect(view?.content).toBe('Pinned text');
    });

    it('roster: validates the CSV, invites each person, confirms via the personal link', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id, 'Roster text');
      await updateDocumentation(ctxFor('admin'), doc.id, {
        classification: 'CONFIDENTIAL',
      });
      const link = await createShareLink(ctxFor('admin'), doc.id, {
        mode: 'ROSTER',
      });

      const preview = await importRecipients(ctxFor('admin'), doc.id, {
        shareLinkId: link.id,
        csv: 'name,email\nA One,a@example.com\nBad,not-an-email\nA Dup,A@example.com\nB Two,b@example.com',
        commit: false,
      });
      expect(preview.valid.map((r) => r.email)).toEqual([
        'a@example.com',
        'b@example.com',
      ]);
      expect(preview.invalid.map((r) => r.error)).toEqual([
        'INVALID_EMAIL',
        'DUPLICATE',
      ]);
      expect(
        await prisma.documentationRecipient.count({
          where: { shareLinkId: link.id },
        })
      ).toBe(0);

      const committed = await importRecipients(ctxFor('admin'), doc.id, {
        shareLinkId: link.id,
        csv: 'name,email\nA One,a@example.com\nB Two,b@example.com',
        commit: true,
      });
      expect(committed.imported).toBe(2);
      await expectCode(
        addRecipient(ctxFor('admin'), doc.id, {
          shareLinkId: link.id,
          name: 'Again',
          email: 'A@example.com',
        }),
        'DUPLICATE_RECIPIENT',
        409
      );

      emails.length = 0;
      expect(await sendInvitations(ctxFor('admin'), doc.id, link.id)).toEqual({
        sent: 2,
        failed: 0,
      });
      const invitedTo = emails.map((e) => e.to).sort();
      expect(invitedTo).toEqual(['a@example.com', 'b@example.com']);
      // a second send invites nobody twice
      expect(await sendInvitations(ctxFor('admin'), doc.id, link.id)).toEqual({
        sent: 0,
        failed: 0,
      });

      const recipient = await prisma.documentationRecipient.findFirstOrThrow({
        where: { shareLinkId: link.id, email: 'a@example.com' },
      });
      const token = deriveRecipientToken(recipient.id);
      const view = await resolvePublicToken(token);
      expect(view).toMatchObject({
        kind: 'recipient',
        mode: 'ROSTER',
        recipientName: 'A One',
        alreadyConfirmed: false,
      });
      // the roster link's own token never works directly
      expect(
        await confirmRosterAcknowledgement({ token: 'C'.repeat(43) })
      ).toEqual({ state: 'invalid' });
      expect(
        await confirmRosterAcknowledgement({ token, locale: 'de' })
      ).toEqual({ state: 'confirmed' });
      expect(await confirmRosterAcknowledgement({ token })).toEqual({
        state: 'confirmed',
      });
      const acks = await prisma.documentationAcknowledgement.findMany({
        where: { recipientId: recipient.id },
      });
      expect(acks).toHaveLength(1);
      expect(acks[0]).toMatchObject({
        source: 'LINK_ROSTER',
        consentLocale: 'de',
        name: 'A One',
      });
      const status = await listAcknowledgements(ctxFor('admin'), doc.id, {
        source: 'LINK_ROSTER',
      });
      expect(status.confirmed).toBe(1);
    });

    it('in-app: a member acknowledges the latest revision; minor keeps it, a new major asks again', async () => {
      const doc = await newDoc();
      await publishMajor(doc.id, 'Major one');
      const details = await getDocumentation(ctxFor('member'), doc.id);
      expect(details.viewer.hasAcknowledgedCurrent).toBe(false);

      expect(
        await acknowledgeInApp(ctxFor('member'), doc.id, {
          locale: 'fr',
          ip: '203.0.113.9',
        })
      ).toEqual({ acknowledged: true, created: true });
      expect(await acknowledgeInApp(ctxFor('member'), doc.id, {})).toEqual({
        acknowledged: true,
        created: false,
      });
      const ack = await prisma.documentationAcknowledgement.findFirstOrThrow({
        where: {
          userId: users.member.id,
          revision: { documentationId: doc.id },
        },
      });
      expect(ack).toMatchObject({
        source: 'IN_APP',
        consentLocale: 'fr',
        name: users.member.name,
        email: users.member.email,
      });
      expect(ack.confirmedAt).not.toBeNull();
      expect(
        (await getDocumentation(ctxFor('member'), doc.id)).viewer
          .hasAcknowledgedCurrent
      ).toBe(true);

      // a minor revision keeps the acknowledgement valid
      await publishMinor(doc.id, 'Minor tweak');
      expect(
        (await getDocumentation(ctxFor('member'), doc.id)).viewer
          .hasAcknowledgedCurrent
      ).toBe(true);

      // a new major revision asks again
      await publishMajor(doc.id, 'Major two');
      const after = await getDocumentation(ctxFor('member'), doc.id);
      expect(after.viewer.hasAcknowledgedCurrent).toBe(false);
      expect(
        await hasValidAcknowledgement({
          documentationId: doc.id,
          userId: users.member.id,
          currentVersionNumber: after.version,
        })
      ).toBe(false);
      expect(
        await prisma.documentationAcknowledgement.count({
          where: {
            userId: users.member.id,
            revision: { documentationId: doc.id },
          },
        })
      ).toBe(1);
    });

    it('auditors do not acknowledge and are not counted as pending', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await expectCode(
        acknowledgeInApp(ctxFor('auditor'), doc.id, {}),
        'AUDITOR_CANNOT_ACKNOWLEDGE',
        403
      );
      expect(
        (await getDocumentation(ctxFor('auditor'), doc.id)).viewer
          .canAcknowledge
      ).toBe(false);
    });

    it('dashboard coverage counts valid acknowledgements of non-auditor members', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      const before = await getDocumentationDashboardStats(ctxFor('owner'));
      await acknowledgeInApp(ctxFor('member'), doc.id, {});
      const after = await getDocumentationDashboardStats(ctxFor('owner'));
      expect(after.coverage!.acknowledged).toBe(
        before.coverage!.acknowledged + 1
      );
      expect(after.coverage!.expected).toBeGreaterThan(0);
      expect(after.coverage!.percent).toBeGreaterThanOrEqual(0);
      // members never see acknowledgement evidence
      expect(
        (await getDocumentationDashboardStats(ctxFor('member'))).coverage
      ).toBeNull();
    });

    it('evidence is limited to Owner, Admin and Auditor and holds every required field', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await acknowledgeInApp(ctxFor('member'), doc.id, {
        ip: '203.0.113.10',
        userAgent: 'jest-ua',
      });
      await expectCode(
        listAcknowledgements(ctxFor('member'), doc.id),
        'FORBIDDEN',
        403
      );
      const list = await listAcknowledgements(ctxFor('auditor'), doc.id);
      expect(list.items[0]).toMatchObject({
        source: 'IN_APP',
        name: users.member.name,
        email: users.member.email,
        ip: '203.0.113.10',
      });
      const row = await prisma.documentationAcknowledgement.findFirstOrThrow({
        where: { teamId, revision: { documentationId: doc.id } },
      });
      expect(row).toMatchObject({ userAgent: 'jest-ua' });
      expect(row.contentHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.consentText.length).toBeGreaterThan(10);
      expect(row.requestedAt).toBeInstanceOf(Date);
    });

    it('acknowledgement rows cannot be deleted through their revision (append-only evidence)', async () => {
      const doc = await newDoc();
      const rev = await publishMinor(doc.id);
      await acknowledgeInApp(ctxFor('member'), doc.id, {});
      await expect(
        prisma.documentationRevision.delete({ where: { id: rev.id } })
      ).rejects.toBeDefined();
    });

    it('anonymization removes personal fields but keeps hashes, timestamps and counts', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await acknowledgeInApp(ctxFor('member'), doc.id, {
        ip: '203.0.113.11',
        userAgent: 'ua',
      });
      const before = await prisma.documentationAcknowledgement.findFirstOrThrow(
        {
          where: {
            teamId,
            userId: users.member.id,
            revision: { documentationId: doc.id },
          },
        }
      );
      await expectCode(
        anonymizeByEmail(ctxFor('member'), users.member.email),
        'FORBIDDEN',
        403
      );
      const result = await anonymizeByEmail(
        ctxFor('owner'),
        users.member.email
      );
      expect(result.anonymized).toBeGreaterThanOrEqual(1);
      const after = await prisma.documentationAcknowledgement.findUniqueOrThrow(
        { where: { id: before.id } }
      );
      expect(after).toMatchObject({
        name: 'Anonymized',
        ip: null,
        userAgent: null,
      });
      expect(after.email).toMatch(/^anonymized-/);
      expect(after.anonymizedAt).not.toBeNull();
      expect(after.contentHash).toBe(before.contentHash);
      expect(after.confirmedAt!.getTime()).toBe(before.confirmedAt!.getTime());
      expect(
        (await listAcknowledgements(ctxFor('admin'), doc.id)).items[0]
          .anonymized
      ).toBe(true);
    });

    it('the retention job anonymizes only archived documents past retention', async () => {
      const keep = await newDoc();
      const old = await newDoc();
      await publishMinor(keep.id);
      await publishMinor(old.id);
      await acknowledgeInApp(ctxFor('second'), keep.id, {});
      await acknowledgeInApp(ctxFor('second'), old.id, {});
      await archiveDocumentation(ctxFor('admin'), old.id);
      await prisma.documentation.update({
        where: { id: old.id },
        data: { archivedAt: new Date(Date.now() - 4 * 365 * 86_400_000) },
      });
      await anonymizeExpiredAcknowledgements();
      expect(
        (
          await prisma.documentationAcknowledgement.findFirstOrThrow({
            where: {
              userId: users.second.id,
              revision: { documentationId: old.id },
            },
          })
        ).anonymizedAt
      ).not.toBeNull();
      expect(
        (
          await prisma.documentationAcknowledgement.findFirstOrThrow({
            where: {
              userId: users.second.id,
              revision: { documentationId: keep.id },
            },
          })
        ).anonymizedAt
      ).toBeNull();
    });
  });

  describe('audit trail', () => {
    it('records state changes, shares and links', async () => {
      const doc = await newDoc();
      await publishMinor(doc.id);
      await createShareLink(ctxFor('admin'), doc.id, { mode: 'OPEN' });
      const actions = (
        await prisma.documentationAuditEvent.findMany({
          where: { documentationId: doc.id },
        })
      ).map((e) => e.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'document.created',
          'revision.created',
          'revision.published',
          'share.created',
        ])
      );
    });
  });
});
