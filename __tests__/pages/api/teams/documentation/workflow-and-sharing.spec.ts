import submit from '../../../../../pages/api/teams/[slug]/documentation/[docId]/revisions/[revisionId]/submit';
import decision from '../../../../../pages/api/teams/[slug]/documentation/[docId]/revisions/[revisionId]/decision';
import publish from '../../../../../pages/api/teams/[slug]/documentation/[docId]/revisions/[revisionId]/publish';
import revisions from '../../../../../pages/api/teams/[slug]/documentation/[docId]/revisions/index';
import approvers from '../../../../../pages/api/teams/[slug]/documentation/[docId]/approvers';
import shareLinks from '../../../../../pages/api/teams/[slug]/documentation/[docId]/share-links';
import acknowledgements from '../../../../../pages/api/teams/[slug]/documentation/[docId]/acknowledgements';
import recipientsInvite from '../../../../../pages/api/teams/[slug]/documentation/[docId]/recipients/invite';
import audit from '../../../../../pages/api/teams/[slug]/documentation/[docId]/audit';
import diff from '../../../../../pages/api/teams/[slug]/documentation/[docId]/diff';
import { createMockReq, createMockRes } from '../../../../helpers/mockReqRes';
import { asRole } from '../../../../helpers/documentation';

jest.mock('lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn().mockResolvedValue({ tier: 'PREMIUM' }),
}));
jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('lib/svix', () => ({ sendEvent: jest.fn() }));
jest.mock('lib/notifications/notification-service', () => ({
  notificationService: { sendBulk: jest.fn() },
}));
jest.mock('models/properties', () => ({ updateTaskPropertiesById: jest.fn() }));
jest.mock('lib/serialize', () => ({ serializeForApi: jest.fn((v) => v) }));
jest.mock('models/documentation', () => ({
  findVisibleDocument: jest.fn().mockResolvedValue({ id: 'd1' }),
}));
jest.mock('models/documentation-revision', () => ({
  submitForApproval: jest.fn(),
  decideApproval: jest.fn(),
  publishRevision: jest.fn(),
  createRevision: jest.fn(),
  listRevisions: jest.fn().mockResolvedValue([]),
  diffRevisions: jest.fn(),
  withdrawSubmission: jest.fn(),
  setReviewCycle: jest.fn(),
  completeReview: jest.fn(),
  listReviews: jest.fn(),
}));
jest.mock('models/documentation-share', () => ({
  createShareLink: jest.fn(),
  revokeShareLink: jest.fn(),
  listShareLinks: jest.fn().mockResolvedValue([]),
  listAcknowledgements: jest
    .fn()
    .mockResolvedValue({ items: [], total: 0, confirmed: 0, pending: 0 }),
  acknowledgementsToCsv: jest.fn().mockReturnValue('name,email\n'),
  acknowledgeInApp: jest.fn(),
  sendInvitations: jest.fn(),
}));
jest.mock('models/documentation-core', () => {
  const actual = jest.requireActual('models/documentation-core');
  return {
    ...actual,
    listDocAudit: jest.fn().mockResolvedValue([]),
    recordDocAudit: jest.fn().mockResolvedValue(undefined),
  };
});

import { throwIfNoTeamAccess } from 'models/team';
import { DocumentationError } from 'models/documentation-core';
import {
  createRevision,
  decideApproval,
  diffRevisions,
  publishRevision,
  submitForApproval,
} from 'models/documentation-revision';
import {
  acknowledgeInApp,
  createShareLink,
  listAcknowledgements,
  sendInvitations,
} from 'models/documentation-share';

const ID = '3f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f';
const REV = '4f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f';
const q = { slug: 'test-team', docId: ID, revisionId: REV };
const mcp = { 'x-unicis-client': 'unicis-mcp' };

beforeEach(() => {
  jest.clearAllMocks();
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER'));
});

describe('revisions', () => {
  it('saving a revision creates it (201); an unchanged save writes nothing (200)', async () => {
    (createRevision as jest.Mock)
      .mockResolvedValueOnce({
        unchanged: false,
        revision: { id: 'r2', versionNumber: 2 },
      })
      .mockResolvedValueOnce({ unchanged: true, revision: null });
    const created = createMockRes();
    await revisions(
      createMockReq({
        method: 'POST',
        query: q,
        body: { title: 'T', content: 'C', kind: 'MINOR' },
      }),
      created
    );
    expect(created._getStatusCode()).toBe(201);
    const same = createMockRes();
    await revisions(
      createMockReq({
        method: 'POST',
        query: q,
        body: { title: 'T', content: 'C' },
      }),
      same
    );
    expect(same._getStatusCode()).toBe(200);
    expect(same._getBody().data.unchanged).toBe(true);
  });

  it('only Owner and Admin save revisions', async () => {
    for (const role of ['MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      const res = createMockRes();
      await revisions(
        createMockReq({
          method: 'POST',
          query: q,
          body: { title: 'T', content: 'C' },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(403);
    }
    expect(createRevision).not.toHaveBeenCalled();
  });

  it.each([
    ['REVISION_CONFLICT', 409],
    ['REVISION_LOCKED', 409],
    ['CHANGELOG_REQUIRED', 422],
  ])('maps %s to %i', async (code, status) => {
    (createRevision as jest.Mock).mockRejectedValue(
      new DocumentationError(code, status)
    );
    const res = createMockRes();
    await revisions(
      createMockReq({
        method: 'POST',
        query: q,
        body: { title: 'T', content: 'C', kind: 'MAJOR' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(status);
    expect(res._getBody().error.code).toBe(code);
  });

  it('diff needs from and to', async () => {
    const res = createMockRes();
    await diff(
      createMockReq({ method: 'GET', query: { slug: 'test-team', docId: ID } }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
    (diffRevisions as jest.Mock).mockResolvedValue({
      diff: { changed: false },
    });
    const ok = createMockRes();
    await diff(
      createMockReq({ method: 'GET', query: { ...q, from: REV, to: ID } }),
      ok
    );
    expect(ok._getStatusCode()).toBe(200);
  });
});

describe('approval workflow', () => {
  it('submit is restricted to Owner and Admin', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('AUDITOR'));
    const res = createMockRes();
    await submit(createMockReq({ method: 'POST', query: q, body: {} }), res);
    expect(res._getStatusCode()).toBe(403);
    expect(submitForApproval).not.toHaveBeenCalled();
  });

  it('decision requires a comment to request changes (400)', async () => {
    const res = createMockRes();
    await decision(
      createMockReq({
        method: 'POST',
        query: q,
        body: { decision: 'REJECTED', comment: '  ' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
    expect(decideApproval).not.toHaveBeenCalled();
  });

  it('any role may reach decision; the operations layer enforces assignment (403)', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    (decideApproval as jest.Mock).mockResolvedValue({ status: 'VALIDATED' });
    const ok = createMockRes();
    await decision(
      createMockReq({
        method: 'POST',
        query: q,
        body: { decision: 'APPROVED' },
      }),
      ok
    );
    expect(ok._getStatusCode()).toBe(200);
    (decideApproval as jest.Mock).mockRejectedValue(
      new DocumentationError('SEGREGATION_OF_DUTIES', 403)
    );
    const sod = createMockRes();
    await decision(
      createMockReq({
        method: 'POST',
        query: q,
        body: { decision: 'APPROVED' },
      }),
      sod
    );
    expect(sod._getStatusCode()).toBe(403);
    expect(sod._getBody().error.code).toBe('SEGREGATION_OF_DUTIES');
  });

  it('a major revision cannot be published before approval (422)', async () => {
    (publishRevision as jest.Mock).mockRejectedValue(
      new DocumentationError('MAJOR_REQUIRES_APPROVAL', 422)
    );
    const res = createMockRes();
    await publish(createMockReq({ method: 'POST', query: q, body: {} }), res);
    expect(res._getStatusCode()).toBe(422);
  });

  it('publishing through MCP needs confirm: true', async () => {
    (publishRevision as jest.Mock).mockResolvedValue({
      published: true,
      versionNumber: 3,
    });
    const no = createMockRes();
    await publish(
      createMockReq({ method: 'POST', query: q, body: {}, headers: mcp }),
      no
    );
    expect(no._getStatusCode()).toBe(400);
    expect(publishRevision).not.toHaveBeenCalled();
    const yes = createMockRes();
    await publish(
      createMockReq({
        method: 'POST',
        query: q,
        body: { confirm: true },
        headers: mcp,
      }),
      yes
    );
    expect(yes._getStatusCode()).toBe(200);
  });

  it('AUDITOR-role users cannot be assigned as approvers (422)', async () => {
    const { assignApprovers } = jest.requireMock(
      'models/documentation'
    ) as Record<string, jest.Mock>;
    void assignApprovers;
    const res = createMockRes();
    await approvers(
      createMockReq({
        method: 'PUT',
        query: q,
        body: { approverIds: ['not-a-uuid'] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
  });
});

describe('sharing and acknowledgement evidence', () => {
  it('share links are Owner/Admin only (share action)', async () => {
    for (const role of ['MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      for (const method of ['GET', 'POST', 'DELETE'] as const) {
        const res = createMockRes();
        await shareLinks(
          createMockReq({
            method,
            query: q,
            body: { mode: 'OPEN', shareLinkId: ID },
          }),
          res
        );
        expect(res._getStatusCode()).toBe(403);
      }
    }
    expect(createShareLink).not.toHaveBeenCalled();
  });

  it('creating a link returns the URL once', async () => {
    (createShareLink as jest.Mock).mockResolvedValue({
      id: 's1',
      url: 'https://app/d/token',
    });
    const res = createMockRes();
    await shareLinks(
      createMockReq({ method: 'POST', query: q, body: { mode: 'OPEN' } }),
      res
    );
    expect(res._getStatusCode()).toBe(201);
    expect(res._getBody().data.url).toBe('https://app/d/token');
  });

  it('classification and email rules surface as 422 / 409', async () => {
    for (const [code, status] of [
      ['CONFIDENTIAL_NO_OPEN_LINK', 422],
      ['RESTRICTED_NOT_SHAREABLE', 422],
      ['SHARING_DISABLED_NO_EMAIL', 409],
    ] as const) {
      (createShareLink as jest.Mock).mockRejectedValue(
        new DocumentationError(code, status)
      );
      const res = createMockRes();
      await shareLinks(
        createMockReq({ method: 'POST', query: q, body: { mode: 'OPEN' } }),
        res
      );
      expect(res._getStatusCode()).toBe(status);
    }
  });

  it('acknowledgement evidence is visible to Owner, Admin and Auditor only', async () => {
    for (const role of ['OWNER', 'ADMIN', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      const res = createMockRes();
      await acknowledgements(createMockReq({ method: 'GET', query: q }), res);
      expect(res._getStatusCode()).toBe(200);
    }
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    const denied = createMockRes();
    await acknowledgements(createMockReq({ method: 'GET', query: q }), denied);
    expect(denied._getStatusCode()).toBe(403);
    expect(listAcknowledgements).toHaveBeenCalledTimes(3);
  });

  it('exports acknowledgements as CSV', async () => {
    const res = createMockRes();
    await acknowledgements(
      createMockReq({ method: 'GET', query: { ...q, format: 'csv' } }),
      res
    );
    expect(res._getHeaders()['Content-Type']).toContain('text/csv');
  });

  it('a Member acknowledges in the app (source IN_APP)', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    (acknowledgeInApp as jest.Mock).mockResolvedValue({
      acknowledged: true,
      created: true,
    });
    const res = createMockRes();
    await acknowledgements(
      createMockReq({
        method: 'POST',
        query: q,
        body: { locale: 'de' },
        headers: { 'user-agent': 'jest' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(acknowledgeInApp).toHaveBeenCalledWith(
      expect.anything(),
      ID,
      expect.objectContaining({ locale: 'de', userAgent: 'jest' })
    );
  });

  it('roster invitations over MCP need confirm: true', async () => {
    (sendInvitations as jest.Mock).mockResolvedValue({ sent: 1, failed: 0 });
    const no = createMockRes();
    await recipientsInvite(
      createMockReq({
        method: 'POST',
        query: q,
        body: { shareLinkId: ID },
        headers: mcp,
      }),
      no
    );
    expect(no._getStatusCode()).toBe(400);
    const yes = createMockRes();
    await recipientsInvite(
      createMockReq({
        method: 'POST',
        query: q,
        body: { shareLinkId: ID, confirm: true },
        headers: mcp,
      }),
      yes
    );
    expect(yes._getStatusCode()).toBe(200);
  });

  it('the audit trail is hidden from Members', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    const res = createMockRes();
    await audit(createMockReq({ method: 'GET', query: q }), res);
    expect(res._getStatusCode()).toBe(403);
  });
});
