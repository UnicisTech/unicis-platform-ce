import type { NextApiRequest, NextApiResponse } from 'next';
import { TextDecoder, TextEncoder } from 'util';
import { createMockReq, createMockRes } from '../../../../helpers/mockReqRes';
import {
  incidentActorFixture as user,
  incidentReportFixture as report,
} from '../../../../helpers/incident';

jest.mock('lib/prisma', () => ({
  prisma: {
    team: { findUniqueOrThrow: jest.fn() },
    teamMember: { findFirstOrThrow: jest.fn() },
  },
}));
jest.mock('lib/licensing/access', () => ({ getTeamEntitlement: jest.fn() }));
jest.mock('lib/session', () => ({ getSession: jest.fn() }));
jest.mock('lib/api-key-auth', () => ({ verifyApiKey: jest.fn() }));
jest.mock('lib/svix', () => ({ findOrCreateApp: jest.fn() }));
jest.mock('models/subscription', () => ({ addSubscription: jest.fn() }));
jest.mock('lib/matomo/server', () => ({ trackServerEvent: jest.fn() }));
jest.mock('models/incident', () => ({
  ...jest.requireActual('models/incident'),
  createIncidentReport: jest.fn(),
  updateIncidentReport: jest.fn(),
  deleteIncidentReport: jest.fn(),
}));

import { prisma } from 'lib/prisma';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { getSession } from 'lib/session';
import { verifyApiKey } from 'lib/api-key-auth';
import { trackServerEvent } from 'lib/matomo/server';
import { MatomoEvent } from 'lib/matomo/events';

const team = {
  id: 'team-1',
  slug: 'test-team',
  name: 'Test Team',
  subscription: { plan: 'PREMIUM', status: 'ACTIVE' },
};
const member = {
  id: 'membership-1',
  userId: user.id,
  teamId: team.id,
  role: 'MEMBER',
  team,
};
const task = {
  id: 1,
  taskNumber: 5,
  title: 'Incident name',
  teamId: team.id,
  properties: { incident_report: report },
};
const prismaMock = prisma as unknown as {
  team: { findUniqueOrThrow: jest.Mock };
  teamMember: { findFirstOrThrow: jest.Mock };
};

let handler: (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>;
let createMock: jest.Mock;
let updateMock: jest.Mock;
let deleteMock: jest.Mock;
let ReporterError: typeof import('models/incident').IncidentReporterError;
let ApiError: typeof import('lib/errors').ApiError;

const request = (overrides: Partial<NextApiRequest> = {}) =>
  createMockReq({
    method: 'POST',
    query: { slug: team.slug, taskNumber: '5' },
    body: { nextReport: report },
    ...overrides,
  });

// Model the real response's sent state, including errors sent by Bearer auth.
const response = () => {
  const res = createMockRes();
  let sent = false;
  Object.defineProperty(res, 'headersSent', { get: () => sent });
  const json = res.json.bind(res);
  res.json = jest.fn((body) => {
    sent = true;
    return json(body);
  });
  return res;
};

describe('incident API with shared authentication and real role permissions', () => {
  beforeAll(async () => {
    Object.assign(global, { TextEncoder, TextDecoder });
    ({ default: handler } = await import(
      '../../../../../pages/api/teams/[slug]/tasks/[taskNumber]/incident'
    ));
    const model = await import('models/incident');
    createMock = model.createIncidentReport as jest.Mock;
    updateMock = model.updateIncidentReport as jest.Mock;
    deleteMock = model.deleteIncidentReport as jest.Mock;
    ReporterError = model.IncidentReporterError;
    ({ ApiError } = await import('lib/errors'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (getSession as jest.Mock).mockResolvedValue({ user });
    (getTeamEntitlement as jest.Mock).mockResolvedValue({ tier: 'PREMIUM' });
    prismaMock.teamMember.findFirstOrThrow.mockResolvedValue(member);
    prismaMock.team.findUniqueOrThrow.mockResolvedValue(team);
    (verifyApiKey as jest.Mock).mockResolvedValue({
      apiKey: { id: 'key-1', teamId: team.id },
      admin: { ...member, role: 'ADMIN', user },
    });
    createMock.mockReset().mockResolvedValue({ task, event: 'created' });
    updateMock.mockReset().mockResolvedValue({ task, event: 'updated' });
    deleteMock.mockReset();
    deleteMock.mockResolvedValue(task);
  });

  it.each(['OWNER', 'ADMIN', 'MEMBER'])(
    'allows %s to create, update and remove a report using task:update',
    async (role) => {
      prismaMock.teamMember.findFirstOrThrow.mockResolvedValue({
        ...member,
        role,
      });
      for (const event of ['created', 'updated']) {
        const updating = event === 'updated';
        const res = response();
        await handler(
          request({
            method: updating ? 'PATCH' : 'POST',
            body: updating
              ? { changes: { AssetName: 'New asset' } }
              : { nextReport: report },
          }),
          res
        );
        expect(res._getStatusCode()).toBe(200);
        expect(res._getBody()).toEqual({ data: { task }, error: null });
        expect(updating ? updateMock : createMock).toHaveBeenLastCalledWith({
          user,
          slug: team.slug,
          taskNumber: 5,
          ...(updating
            ? { changes: { AssetName: 'New asset' } }
            : { nextReport: report }),
        });
        expect(trackServerEvent).toHaveBeenLastCalledWith(
          event === 'created'
            ? MatomoEvent.IncidentCreated
            : MatomoEvent.IncidentUpdated,
          'high'
        );
      }
      const res = response();
      await handler(
        request({ method: 'DELETE', body: { prevReport: { fake: true } } }),
        res
      );
      expect(res._getStatusCode()).toBe(200);
      expect(res._getBody()).toEqual({ data: {}, error: null });
      expect(deleteMock).toHaveBeenLastCalledWith({
        user,
        slug: team.slug,
        taskNumber: 5,
      });
    }
  );

  it.each(['POST', 'PATCH', 'DELETE'])(
    'denies AUDITOR %s without a model call',
    async (method) => {
      prismaMock.teamMember.findFirstOrThrow.mockResolvedValue({
        ...member,
        role: 'AUDITOR',
      });
      const res = response();
      await handler(request({ method }), res);
      expect(res._getStatusCode()).toBe(403);
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
      expect(deleteMock).not.toHaveBeenCalled();
    }
  );

  it.each(['POST', 'PATCH', 'DELETE'])(
    'denies %s without a verified paid entitlement despite an active subscription',
    async (method) => {
      (getTeamEntitlement as jest.Mock).mockResolvedValue({
        tier: 'COMMUNITY',
      });
      const res = response();
      await handler(request({ method }), res);
      expect(res._getStatusCode()).toBe(403);
      expect(res.json).toHaveBeenCalledWith({
        data: null,
        error: { message: expect.stringMatching(/not included/) },
      });
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
      expect(deleteMock).not.toHaveBeenCalled();
    }
  );

  it('returns 401 when there is no authenticated session', async () => {
    (getSession as jest.Mock).mockResolvedValue(null);
    const res = response();
    await handler(request(), res);
    expect(res._getStatusCode()).toBe(401);
    expect(createMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
    expect(prismaMock.teamMember.findFirstOrThrow).not.toHaveBeenCalled();
  });

  it('rejects a session without membership in the requested team', async () => {
    prismaMock.teamMember.findFirstOrThrow.mockRejectedValue({ code: 'P2025' });
    const res = response();
    await handler(request(), res);
    expect(res._getStatusCode()).toBe(403);
    expect(prismaMock.teamMember.findFirstOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: user.id,
          team: { slug: team.slug },
        }),
      })
    );
    expect(createMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('supports team-scoped Bearer authentication without a session and uses the API actor', async () => {
    const res = response();
    await handler(
      request({ headers: { authorization: 'Bearer test-key' } }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(verifyApiKey).toHaveBeenCalledWith('test-key', team.slug);
    expect(getSession).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({
          id: user.id,
          roles: [{ teamId: team.id, role: 'ADMIN' }],
        }),
      })
    );
  });

  it.each([
    [401, 'Invalid API key'],
    [401, 'API key has expired'],
    [401, 'API key does not belong to this team'],
  ])(
    'preserves Bearer auth error %s (%s) without sending twice',
    async (status, message) => {
      (verifyApiKey as jest.Mock).mockRejectedValue(
        new ApiError(status, message)
      );
      const res = response();
      await handler(
        request({ headers: { authorization: 'Bearer invalid-key' } }),
        res
      );
      expect(res._getStatusCode()).toBe(status);
      expect(res._getBody().error.message).toBe(message);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    }
  );

  it.each(['POST', 'PATCH', 'DELETE'])(
    'returns 404 for a missing team-scoped task on %s',
    async (method) => {
      createMock.mockResolvedValue(null);
      updateMock.mockResolvedValue(null);
      deleteMock.mockResolvedValue(null);
      const res = response();
      await handler(
        request({
          method,
          body: method === 'PATCH' ? { changes: {} } : { nextReport: report },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(404);
      expect(res._getBody().error.message).toBe('Task not found');
      expect(trackServerEvent).not.toHaveBeenCalled();
    }
  );

  it.each([
    '',
    'abc',
    '0',
    '-1',
    '1.5',
    '1e2',
    'Infinity',
    '9007199254740992',
    ['5'],
    undefined,
  ])(
    'rejects invalid task number %p before auth or persistence',
    async (taskNumber) => {
      const res = response();
      await handler(request({ query: { slug: team.slug, taskNumber } }), res);
      expect(res._getStatusCode()).toBe(400);
      expect(getSession).not.toHaveBeenCalled();
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    }
  );

  it.each(['', ['test-team'], undefined])(
    'rejects invalid team slug %p',
    async (slug) => {
      const res = response();
      await handler(request({ query: { slug, taskNumber: '5' } }), res);
      expect(res._getStatusCode()).toBe(400);
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    {},
    { nextReport: null },
    { nextReport: [] },
    { nextReport: { ...report, Severity: 'invalid' } },
    { nextReport: { ...report, Description: ' ' } },
    { nextReport: { ...report, DateOfDetection: '9999-01-01' } },
    { nextReport: { ...report, CrossBorderImpact: true } },
    { nextReport: { ...report, RootCause: 'x'.repeat(2001) } },
    { nextReport: report, prevReport: { Status: 'completed' } },
    { nextReport: report, incident_audit_logs: [] },
  ])('rejects invalid or forged payload %#', async (body) => {
    const res = response();
    await handler(request({ body }), res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getBody()).toMatchObject({
      data: null,
      error: { message: 'Invalid request body', issues: expect.any(Array) },
    });
    expect(createMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it('returns a field error for an invalid reporter without tracking a save', async () => {
    createMock.mockRejectedValue(new ReporterError());
    const res = response();
    await handler(request(), res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getBody().error.issues).toEqual([
      {
        path: ['nextReport', 'ReporterId'],
        message: 'Reporter must be a member of this team',
      },
    ]);
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it('uses normalized values and boolean defaults, without accepting client previous state', async () => {
    const res = response();
    await handler(
      request({
        body: {
          nextReport: {
            ...report,
            Scope: ' Scope ',
            RootCause: '',
            SuspectedUnlawfulAct: undefined,
            CrossBorderImpact: undefined,
          },
        },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ nextReport: { ...report, Scope: 'Scope' } })
    );
  });

  it('accepts a single-field PATCH without inserting defaults or previous state', async () => {
    const res = response();
    await handler(
      request({
        method: 'PATCH',
        body: { changes: { AssetName: '  New asset  ' } },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    expect(updateMock).toHaveBeenCalledWith({
      user,
      slug: team.slug,
      taskNumber: 5,
      changes: { AssetName: 'New asset' },
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { changes: null },
    { changes: [] },
    { changes: { Severity: 'urgent' } },
    { changes: { Description: ' ' } },
    { changes: { AssetName: null } },
    { changes: { actor: user } },
    { changes: {}, prevReport: report },
  ])('rejects malformed PATCH payload %j', async (body) => {
    const res = response();
    await handler(request({ method: 'PATCH', body }), res);
    expect(res._getStatusCode()).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it.each(['POST', 'PATCH'])(
    'maps reporter errors to the correct %s body field',
    async (method) => {
      (method === 'POST' ? createMock : updateMock).mockRejectedValue(
        new ReporterError()
      );
      const res = response();
      await handler(
        request({
          method,
          body:
            method === 'POST'
              ? { nextReport: report }
              : { changes: { ReporterId: 'outsider' } },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(400);
      expect(res._getBody().error.issues[0].path).toEqual([
        method === 'POST' ? 'nextReport' : 'changes',
        'ReporterId',
      ]);
      expect(trackServerEvent).not.toHaveBeenCalled();
    }
  );

  it('returns merged-report validation errors from the update transaction as field errors', async () => {
    const { z } = await import('zod');
    updateMock.mockRejectedValue(
      new z.ZodError([
        {
          code: 'custom',
          path: ['CrossBorderImpactDetails'],
          message: 'Provide cross-border impact details',
        },
      ])
    );
    const res = response();
    await handler(
      request({
        method: 'PATCH',
        body: { changes: { CrossBorderImpact: true } },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
    expect(res._getBody().error.issues[0].path).toEqual([
      'changes',
      'CrossBorderImpactDetails',
    ]);
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['POST', 409, 'Incident report already exists'],
    ['PATCH', 404, 'Incident report not found'],
  ] as const)(
    'preserves %s resource errors without tracking success',
    async (method, status, message) => {
      (method === 'POST' ? createMock : updateMock).mockRejectedValue(
        new ApiError(status, message)
      );
      const res = response();
      await handler(
        request({
          method,
          body: method === 'POST' ? { nextReport: report } : { changes: {} },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(status);
      expect(res._getBody().error.message).toBe(message);
      expect(trackServerEvent).not.toHaveBeenCalled();
    }
  );

  it('does not track an unchanged report', async () => {
    updateMock.mockResolvedValue({ task, event: null });
    const res = response();
    await handler(request({ method: 'PATCH', body: { changes: {} } }), res);
    expect(res._getStatusCode()).toBe(200);
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it('returns a generic error after a failed write without leaking internals or tracking success', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      createMock.mockRejectedValue(new Error('private database details'));
      const res = response();
      await handler(request(), res);
      expect(res._getStatusCode()).toBe(500);
      expect(JSON.stringify(res._getBody())).not.toContain(
        'private database details'
      );
      expect(trackServerEvent).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
    }
  });

  it.each(['GET', 'PUT', 'OPTIONS'])(
    'returns 405 with allowed methods for %s',
    async (method) => {
      const res = response();
      await handler(request({ method }), res);
      expect(res._getStatusCode()).toBe(405);
      expect(res._getHeaders().Allow).toEqual(['POST', 'PATCH', 'DELETE']);
      expect(getSession).not.toHaveBeenCalled();
      expect(createMock).not.toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    }
  );
});
