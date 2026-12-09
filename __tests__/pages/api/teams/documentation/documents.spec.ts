import handler from '../../../../../pages/api/teams/[slug]/documentation/index';
import itemHandler from '../../../../../pages/api/teams/[slug]/documentation/[docId]/index';
import archiveHandler from '../../../../../pages/api/teams/[slug]/documentation/[docId]/archive';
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
  listDocumentation: jest.fn(),
  createDocumentation: jest.fn(),
  getDocumentation: jest.fn(),
  updateDocumentation: jest.fn(),
  deleteDocumentation: jest.fn(),
  archiveDocumentation: jest.fn(),
}));

import { getTeamEntitlement } from '@/lib/licensing/access';
import { throwIfNoTeamAccess } from 'models/team';
import { DocumentationError } from 'models/documentation-core';
import {
  archiveDocumentation,
  createDocumentation,
  deleteDocumentation,
  listDocumentation,
  updateDocumentation,
} from 'models/documentation';

const query = {
  slug: 'test-team',
  docId: '3f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f',
};

describe('/api/teams/[slug]/documentation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER'));
  });

  it('preserves reads on Community without enabling document mutations', async () => {
    (getTeamEntitlement as jest.Mock).mockResolvedValueOnce({
      tier: 'COMMUNITY',
    });
    const res = createMockRes();
    await handler(
      createMockReq({ method: 'GET', query: { slug: 'test-team' } }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(listDocumentation).toHaveBeenCalledWith(
      expect.objectContaining({ canUsePaidFeatures: false }),
      expect.anything()
    );

    (getTeamEntitlement as jest.Mock).mockResolvedValueOnce({
      tier: 'COMMUNITY',
    });
    const denied = createMockRes();
    await handler(
      createMockReq({
        method: 'POST',
        query: { slug: 'test-team' },
        body: { title: 'x' },
      }),
      denied
    );
    expect(denied._getStatusCode()).toBe(403);
    expect(denied._getBody().error).toMatchObject({
      code: 'LICENSE_REQUIRED',
      requiredTier: 'PREMIUM',
    });
    expect(createDocumentation).not.toHaveBeenCalled();
  });

  it('lists documents for any role with read access', async () => {
    for (const role of ['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      (listDocumentation as jest.Mock).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 15,
        overdueCount: 0,
      });
      const res = createMockRes();
      await handler(
        createMockReq({
          method: 'GET',
          query: { slug: 'test-team', status: 'PUBLISHED' },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(200);
    }
    expect(listDocumentation).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: expect.objectContaining({ role: 'AUDITOR' }),
      }),
      expect.objectContaining({ status: 'PUBLISHED' })
    );
  });

  it('creates a document as Owner and Admin', async () => {
    for (const role of ['OWNER', 'ADMIN'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      (createDocumentation as jest.Mock).mockResolvedValue({
        id: 'd1',
        title: 'AUP',
      });
      const res = createMockRes();
      await handler(
        createMockReq({
          method: 'POST',
          query: { slug: 'test-team' },
          body: { title: 'AUP', templateKey: 'acceptable-use-policy' },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(201);
    }
  });

  it('refuses create for Member and Auditor with 403', async () => {
    for (const role of ['MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      const res = createMockRes();
      await handler(
        createMockReq({
          method: 'POST',
          query: { slug: 'test-team' },
          body: { title: 'x' },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(403);
    }
    expect(createDocumentation).not.toHaveBeenCalled();
  });

  it('validates the body with 400', async () => {
    const res = createMockRes();
    await handler(
      createMockReq({
        method: 'POST',
        query: { slug: 'test-team' },
        body: { title: '   ' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
    expect(createDocumentation).not.toHaveBeenCalled();
  });

  it('returns 405 with an Allow header for unsupported methods', async () => {
    const res = createMockRes();
    await handler(
      createMockReq({ method: 'DELETE', query: { slug: 'test-team' } }),
      res
    );
    expect(res._getStatusCode()).toBe(405);
    expect(res._getHeaders().Allow).toEqual(['GET', 'POST']);
  });
});

describe('/api/teams/[slug]/documentation/[docId]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER'));
  });

  it('maps hard-delete refusal to 409 (never-published drafts only)', async () => {
    (deleteDocumentation as jest.Mock).mockRejectedValue(
      new DocumentationError('DELETE_NOT_ALLOWED_ARCHIVE_INSTEAD', 409)
    );
    const res = createMockRes();
    await itemHandler(createMockReq({ method: 'DELETE', query }), res);
    expect(res._getStatusCode()).toBe(409);
    expect(res._getBody().error.code).toBe(
      'DELETE_NOT_ALLOWED_ARCHIVE_INSTEAD'
    );
  });

  it('only Owner and Admin can update or delete', async () => {
    for (const role of ['MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      for (const method of ['PUT', 'DELETE'] as const) {
        const res = createMockRes();
        await itemHandler(
          createMockReq({ method, query, body: { classification: 'PUBLIC' } }),
          res
        );
        expect(res._getStatusCode()).toBe(403);
      }
    }
    expect(updateDocumentation).not.toHaveBeenCalled();
    expect(deleteDocumentation).not.toHaveBeenCalled();
  });

  it('rejects an empty or invalid update with 400', async () => {
    const res = createMockRes();
    await itemHandler(createMockReq({ method: 'PUT', query, body: {} }), res);
    expect(res._getStatusCode()).toBe(400);
    const res2 = createMockRes();
    await itemHandler(
      createMockReq({
        method: 'PUT',
        query,
        body: { classification: 'TOP_SECRET' },
      }),
      res2
    );
    expect(res2._getStatusCode()).toBe(400);
  });

  it('returns 404 from the operations layer', async () => {
    (updateDocumentation as jest.Mock).mockRejectedValue(
      new DocumentationError('DOCUMENT_NOT_FOUND', 404)
    );
    const res = createMockRes();
    await itemHandler(
      createMockReq({ method: 'PUT', query, body: { type: 'PLAN' } }),
      res
    );
    expect(res._getStatusCode()).toBe(404);
  });

  it('returns 405 for unsupported methods', async () => {
    const res = createMockRes();
    await itemHandler(createMockReq({ method: 'POST', query }), res);
    expect(res._getStatusCode()).toBe(405);
  });
});

describe('/api/teams/[slug]/documentation/[docId]/archive', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('ADMIN'));
    (archiveDocumentation as jest.Mock).mockResolvedValue({
      id: 'd1',
      status: 'ARCHIVED',
    });
  });

  it('archives for a browser session without a confirm flag', async () => {
    const res = createMockRes();
    await archiveHandler(
      createMockReq({ method: 'POST', query, body: {} }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
  });

  it('requires an explicit confirm from MCP clients (spec 14)', async () => {
    const withoutConfirm = createMockRes();
    await archiveHandler(
      createMockReq({
        method: 'POST',
        query,
        body: {},
        headers: { 'x-unicis-client': 'unicis-mcp' },
      }),
      withoutConfirm
    );
    expect(withoutConfirm._getStatusCode()).toBe(400);
    expect(archiveDocumentation).not.toHaveBeenCalled();

    const withConfirm = createMockRes();
    await archiveHandler(
      createMockReq({
        method: 'POST',
        query,
        body: { confirm: true },
        headers: { 'x-unicis-client': 'unicis-mcp' },
      }),
      withConfirm
    );
    expect(withConfirm._getStatusCode()).toBe(200);
    expect(archiveDocumentation).toHaveBeenCalledTimes(1);
  });

  it('refuses Member with 403', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    const res = createMockRes();
    await archiveHandler(
      createMockReq({ method: 'POST', query, body: {} }),
      res
    );
    expect(res._getStatusCode()).toBe(403);
  });
});
