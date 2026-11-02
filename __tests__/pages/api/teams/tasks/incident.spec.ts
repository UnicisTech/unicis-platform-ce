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
jest.mock('lib/session', () => ({ getSession: jest.fn() }));
jest.mock('lib/api-key-auth', () => ({ verifyApiKey: jest.fn() }));
jest.mock('lib/svix', () => ({ findOrCreateApp: jest.fn() }));
jest.mock('models/subscription', () => ({ addSubscription: jest.fn() }));
jest.mock('lib/matomo/server', () => ({ trackServerEvent: jest.fn() }));
jest.mock('models/incident', () => ({
  ...jest.requireActual('models/incident'),
  saveIncidentReport: jest.fn(),
  deleteIncidentReport: jest.fn(),
}));

import { prisma } from 'lib/prisma';
import { getSession } from 'lib/session';
import { verifyApiKey } from 'lib/api-key-auth';
import { trackServerEvent } from 'lib/matomo/server';
import { MatomoEvent } from 'lib/matomo/events';

const team = {
  id: 'team-1',
  slug: 'test-team',
  name: 'Test Team',
  subscription: null,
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
let saveMock: jest.Mock;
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
    saveMock = model.saveIncidentReport as jest.Mock;
    deleteMock = model.deleteIncidentReport as jest.Mock;
    ReporterError = model.IncidentReporterError;
    ({ ApiError } = await import('lib/errors'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (getSession as jest.Mock).mockResolvedValue({ user });
    prismaMock.teamMember.findFirstOrThrow.mockResolvedValue(member);
    prismaMock.team.findUniqueOrThrow.mockResolvedValue(team);
    (verifyApiKey as jest.Mock).mockResolvedValue({
      apiKey: { id: 'key-1', teamId: team.id },
      admin: { ...member, role: 'ADMIN', user },
    });
    saveMock.mockResolvedValue({ task, event: 'created' });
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
        saveMock.mockResolvedValue({ task, event });
        const res = response();
        await handler(request(), res);
        expect(res._getStatusCode()).toBe(200);
        expect(res._getBody()).toEqual({ data: { task }, error: null });
        expect(saveMock).toHaveBeenLastCalledWith({
          user,
          slug: team.slug,
          taskNumber: 5,
          nextReport: report,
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

  it.each(['POST', 'DELETE'])(
    'denies AUDITOR %s without a model call',
    async (method) => {
      prismaMock.teamMember.findFirstOrThrow.mockResolvedValue({
        ...member,
        role: 'AUDITOR',
      });
      const res = response();
      await handler(request({ method }), res);
      expect(res._getStatusCode()).toBe(403);
      expect(saveMock).not.toHaveBeenCalled();
      expect(deleteMock).not.toHaveBeenCalled();
    }
  );

  it('returns 401 when there is no authenticated session', async () => {
    (getSession as jest.Mock).mockResolvedValue(null);
    const res = response();
    await handler(request(), res);
    expect(res._getStatusCode()).toBe(401);
    expect(saveMock).not.toHaveBeenCalled();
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
    expect(saveMock).not.toHaveBeenCalled();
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
    expect(saveMock).toHaveBeenCalledWith(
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
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it.each(['POST', 'DELETE'])(
    'returns 404 for a missing team-scoped task on %s',
    async (method) => {
      saveMock.mockResolvedValue(null);
      deleteMock.mockResolvedValue(null);
      const res = response();
      await handler(request({ method }), res);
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
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it.each(['', ['test-team'], undefined])(
    'rejects invalid team slug %p',
    async (slug) => {
      const res = response();
      await handler(request({ query: { slug, taskNumber: '5' } }), res);
      expect(res._getStatusCode()).toBe(400);
      expect(saveMock).not.toHaveBeenCalled();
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
    expect(saveMock).not.toHaveBeenCalled();
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it('returns a field error for an invalid reporter without tracking a save', async () => {
    saveMock.mockRejectedValue(new ReporterError());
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
    expect(saveMock).toHaveBeenCalledWith(
      expect.objectContaining({ nextReport: { ...report, Scope: 'Scope' } })
    );
  });

  it('does not track an unchanged report', async () => {
    saveMock.mockResolvedValue({ task, event: null });
    const res = response();
    await handler(request(), res);
    expect(res._getStatusCode()).toBe(200);
    expect(trackServerEvent).not.toHaveBeenCalled();
  });

  it('returns a generic error after a failed write without leaking internals or tracking success', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      saveMock.mockRejectedValue(new Error('private database details'));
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

  it.each(['GET', 'PUT', 'PATCH', 'OPTIONS'])(
    'returns 405 with allowed methods for %s',
    async (method) => {
      const res = response();
      await handler(request({ method }), res);
      expect(res._getStatusCode()).toBe(405);
      expect(res._getHeaders().Allow).toEqual(['POST', 'DELETE']);
      expect(getSession).not.toHaveBeenCalled();
      expect(saveMock).not.toHaveBeenCalled();
    }
  );
});
