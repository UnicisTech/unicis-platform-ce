import docTasks from '../../../../../pages/api/teams/[slug]/documentation/[docId]/tasks';
import taskDocs from '../../../../../pages/api/teams/[slug]/tasks/[taskNumber]/documentation';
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
jest.mock('models/documentation', () => ({
  findVisibleDocument: jest.fn().mockResolvedValue({ id: 'd1' }),
  linkDocumentationToTasks: jest.fn(),
  linkTaskToDocumentations: jest.fn(),
  listTasksForDocumentation: jest.fn().mockResolvedValue([]),
  getDocumentationsForTask: jest.fn().mockResolvedValue([]),
  resolveTaskIdsByNumber: jest.fn(),
  unlinkDocumentationFromTask: jest.fn(),
}));

import { throwIfNoTeamAccess } from 'models/team';
import { DocumentationError } from 'models/documentation-core';
import {
  linkDocumentationToTasks,
  linkTaskToDocumentations,
  resolveTaskIdsByNumber,
  unlinkDocumentationFromTask,
} from 'models/documentation';

const DOC = '3f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f';
const docQuery = { slug: 'test-team', docId: DOC };
const taskQuery = { slug: 'test-team', taskNumber: '7' };

describe('document side: /documentation/[docId]/tasks (Appendix A.8)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('ADMIN'));
    (resolveTaskIdsByNumber as jest.Mock).mockResolvedValue([
      { id: 11, taskNumber: 1 },
      { id: 12, taskNumber: 2 },
    ]);
  });

  it('links several tasks and reports created and skipped; repeating creates none', async () => {
    (linkDocumentationToTasks as jest.Mock)
      .mockResolvedValueOnce({ created: 2, skipped: 0 })
      .mockResolvedValueOnce({ created: 0, skipped: 2 });
    const first = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [1, 2] },
      }),
      first
    );
    expect(first._getStatusCode()).toBe(200);
    expect(first._getBody().data).toEqual({ created: 2, skipped: 0 });
    const again = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [1, 2] },
      }),
      again
    );
    expect(again._getBody().data).toEqual({ created: 0, skipped: 2 });
  });

  it('returns 404 for a task of another team and creates nothing', async () => {
    (resolveTaskIdsByNumber as jest.Mock).mockRejectedValue(
      new DocumentationError('TASK_NOT_FOUND', 404)
    );
    const res = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [99] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(404);
    expect(linkDocumentationToTasks).not.toHaveBeenCalled();
  });

  it('returns 409 for an archived document', async () => {
    (linkDocumentationToTasks as jest.Mock).mockRejectedValue(
      new DocumentationError('DOCUMENT_ARCHIVED', 409)
    );
    const res = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [1] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(409);
  });

  it('removes REFERENCE links but refuses system links with 409', async () => {
    (unlinkDocumentationFromTask as jest.Mock)
      .mockResolvedValueOnce({ removed: 1 })
      .mockRejectedValueOnce(new DocumentationError('SYSTEM_LINK_LOCKED', 409));
    (resolveTaskIdsByNumber as jest.Mock).mockResolvedValue([
      { id: 11, taskNumber: 1 },
    ]);
    const ok = createMockRes();
    await docTasks(
      createMockReq({
        method: 'DELETE',
        query: docQuery,
        body: { taskNumber: 1 },
      }),
      ok
    );
    expect(ok._getStatusCode()).toBe(200);
    const locked = createMockRes();
    await docTasks(
      createMockReq({
        method: 'DELETE',
        query: docQuery,
        body: { taskNumber: 1 },
      }),
      locked
    );
    expect(locked._getStatusCode()).toBe(409);
    expect(locked._getBody().error.code).toBe('SYSTEM_LINK_LOCKED');
  });

  it('Auditor (no task edit) gets 403 on POST and DELETE; every role can GET', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('AUDITOR'));
    for (const method of ['POST', 'DELETE'] as const) {
      const res = createMockRes();
      await docTasks(
        createMockReq({
          method,
          query: docQuery,
          body: { taskNumbers: [1], taskNumber: 1 },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(403);
    }
    for (const role of ['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'] as const) {
      (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
      const res = createMockRes();
      await docTasks(createMockReq({ method: 'GET', query: docQuery }), res);
      expect(res._getStatusCode()).toBe(200);
    }
  });

  it('Member who can edit tasks may link (spec 3: if they can edit the task)', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('MEMBER'));
    (linkDocumentationToTasks as jest.Mock).mockResolvedValue({
      created: 1,
      skipped: 0,
    });
    const res = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [1] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
  });

  it('rejects an empty or oversized array with 400 and unsupported methods with 405', async () => {
    const empty = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: [] },
      }),
      empty
    );
    expect(empty._getStatusCode()).toBe(400);
    const big = createMockRes();
    await docTasks(
      createMockReq({
        method: 'POST',
        query: docQuery,
        body: { taskNumbers: Array.from({ length: 201 }, (_, i) => i + 1) },
      }),
      big
    );
    expect(big._getStatusCode()).toBe(400);
    const put = createMockRes();
    await docTasks(createMockReq({ method: 'PUT', query: docQuery }), put);
    expect(put._getStatusCode()).toBe(405);
  });
});

describe('task side: /tasks/[taskNumber]/documentation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER'));
    (resolveTaskIdsByNumber as jest.Mock).mockResolvedValue([
      { id: 21, taskNumber: 7 },
    ]);
  });

  it('links several documents in one call', async () => {
    (linkTaskToDocumentations as jest.Mock).mockResolvedValue({
      created: 2,
      skipped: 0,
    });
    const res = createMockRes();
    await taskDocs(
      createMockReq({
        method: 'POST',
        query: taskQuery,
        body: { docIds: [DOC, '4f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f'] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(linkTaskToDocumentations).toHaveBeenCalledWith(expect.anything(), {
      taskId: 21,
      documentationIds: [DOC, '4f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f'],
    });
  });

  it('rejects an invalid task number with 400', async () => {
    const res = createMockRes();
    await taskDocs(
      createMockReq({
        method: 'GET',
        query: { slug: 'test-team', taskNumber: 'abc' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
  });

  it('refuses Auditor writes with 403', async () => {
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('AUDITOR'));
    const res = createMockRes();
    await taskDocs(
      createMockReq({
        method: 'POST',
        query: taskQuery,
        body: { docIds: [DOC] },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(403);
  });
});
