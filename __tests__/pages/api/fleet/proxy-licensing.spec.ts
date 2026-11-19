/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from 'next';
import proxy from '@/pages/api/fleet/[...path]';
import secret from '@/pages/api/fleet/secret';
import team from '@/pages/api/fleet/team';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import { requestFleetServer } from '@/lib/fleet/server';
import { isFleetMockEnabled } from '@/lib/fleet/mock/config';
import { handleFleetMockRequest } from '@/lib/fleet/mock/handler';
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';

jest.mock('../../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findUnique: jest.fn(), findFirst: jest.fn() },
    subscription: { findUnique: jest.fn() },
  },
}));
jest.mock('../../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../../lib/fleet/mock/config', () => ({
  isFleetMockEnabled: jest.fn(),
}));
jest.mock('../../../../lib/fleet/mock/handler', () => ({
  handleFleetMockRequest: jest.fn(),
}));
jest.mock('../../../../lib/fleet/server', () => ({
  requestFleetServer: jest.fn(),
  sendFleetResponse: async (response: Response, res: NextApiResponse) =>
    res.status(response.status).json({ forwarded: true }),
}));
const originalFetch = global.fetch;
const originalFleetUrl = process.env.FLEET_API_URL;
const membership = prisma.teamMember.findUnique as jest.Mock;
const entitlement = getTeamEntitlement as jest.Mock;
const upstream = requestFleetServer as jest.Mock;
const mockEnabled = isFleetMockEnabled as jest.Mock;
const mockRequest = handleFleetMockRequest as jest.Mock;
const mutationPaths: [string, string[]][] = [
  ['POST', ['node', 'node-a', 'tags']],
  ['DELETE', ['node', 'node-a', 'delete']],
  ['DELETE', ['node', 'node-a', 'delete', 'log', 'log-a']],
  ['DELETE', ['node', 'node-a', 'delete', 'result', 'result-a']],
  ['POST', ['query', 'add']],
  ['PUT', ['query', 'query-a', 'update']],
  ['DELETE', ['query', 'query-a', 'delete']],
  ['POST', ['queries', 'distributed', 'add']],
  ['DELETE', ['queries', 'distributed', 'delete', 'task-a']],
  [
    'DELETE',
    ['queries', 'distributed', 'task-a', 'results', 'delete', 'result-a'],
  ],
  ['POST', ['pack', 'add']],
  ['PUT', ['pack', 'pack-a', 'update']],
  ['DELETE', ['pack', 'pack-a', 'delete']],
  ['POST', ['tag', 'add']],
  ['PUT', ['tag', 'tag-a', 'update']],
  ['DELETE', ['tag', 'tag-a', 'delete']],
];
const paid = (tier: 'PREMIUM' | 'ULTIMATE') =>
  resolveEntitlement({
    teamId: 'team-a',
    hostingType: 'saas',
    license: {
      status: 'verified',
      snapshot: {
        teamId: 'team-a',
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: Date.now() - 1000,
        expiresAtMs: Date.now() + 3600000,
      },
    },
    onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
  });
beforeEach(() => {
  jest.clearAllMocks();
  process.env.FLEET_API_URL = 'http://127.0.0.1:1';
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
  membership.mockResolvedValue({ role: 'ADMIN' });
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
    role: 'ADMIN',
    team: { id: 'team-a', name: 'Test team' },
  });
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  upstream.mockResolvedValue(new Response(null, { status: 200 }));
  mockEnabled.mockReturnValue(false);
  mockRequest.mockResolvedValue(new Response(null, { status: 200 }));
  global.fetch = jest.fn(async () => new Response('{}', { status: 200 }));
});
afterAll(() => {
  global.fetch = originalFetch;
  if (originalFleetUrl === undefined) delete process.env.FLEET_API_URL;
  else process.env.FLEET_API_URL = originalFleetUrl;
});
type Handler = (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>;
const invoke = async (
  handler: Handler,
  method: string,
  query: Record<string, string | string[]>,
  body: unknown = {}
) => {
  const res = createMockRes();
  await handler(
    createMockReq({
      method,
      query,
      body,
      cookies: { 'unicis-fleet-access-token': 'TEST_ONLY_FLEET_COOKIE' },
    }),
    res
  );
  return res;
};

describe.each(['COMMUNITY', 'ULTIMATE'] as const)(
  '%s mutation matrix',
  (tier) => {
    it.each(mutationPaths)(
      'gates %s %j before upstream work',
      async (method, path) => {
        if (tier === 'ULTIMATE') entitlement.mockResolvedValue(paid(tier));
        const res = await invoke(
          proxy,
          method,
          { path: ['v1', 'manager', 'team-a', ...path] },
          { teamId: 'other-team', tier: 'ULTIMATE' }
        );
        expect(res._getStatusCode()).toBe(tier === 'ULTIMATE' ? 200 : 403);
        expect(entitlement).toHaveBeenCalledWith('team-a');
        if (tier === 'COMMUNITY') {
          expect(res._getBody().error.code).toBe('LICENSE_REQUIRED');
          expect(upstream).not.toHaveBeenCalled();
        } else expect(upstream).toHaveBeenCalledTimes(1);
        expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
      }
    );
  }
);
it.each(['PREMIUM', 'ULTIMATE'] as const)(
  'applies the %s threshold to proxy, secret order/renew and team provisioning',
  async (tier) => {
    entitlement.mockResolvedValue(paid(tier));
    const status = tier === 'ULTIMATE' ? 200 : 403;
    expect(
      (
        await invoke(proxy, 'POST', {
          path: ['v1', 'manager', 'team-a', 'queries', 'distributed', 'add'],
        })
      )._getStatusCode()
    ).toBe(status);
    for (const action of ['order', 'renew'])
      expect(
        (
          await invoke(secret, 'POST', {}, { teamId: 'team-a', action })
        )._getStatusCode()
      ).toBe(status);
    expect(
      (await invoke(team, 'POST', {}, { teamId: 'team-a' }))._getStatusCode()
    ).toBe(status);
    if (tier === 'PREMIUM') {
      expect(global.fetch).not.toHaveBeenCalled();
      expect(upstream).not.toHaveBeenCalled();
    }
  }
);
it.each(['order', 'renew', 'team'])(
  'denies Community %s before remote provisioning',
  async (action) => {
    const res = await invoke(
      action === 'team' ? team : secret,
      'POST',
      {},
      { teamId: 'team-a', action }
    );
    expect(res._getStatusCode()).toBe(403);
    expect(global.fetch).not.toHaveBeenCalled();
  }
);
it.each([
  'invalid',
  'revoked',
  'expired',
  'clock-error',
  'grace-exhausted',
] as const)('denies %s state for new execution', async (status) => {
  entitlement.mockResolvedValue({
    ...resolveEntitlement({ teamId: 'team-a' }),
    status,
  });
  const res = await invoke(proxy, 'POST', {
    path: ['v1', 'manager', 'team-a', 'queries', 'distributed', 'add'],
  });
  expect(res._getStatusCode()).toBe(403);
  expect(upstream).not.toHaveBeenCalled();
});
it('retains role-authorized reads without any licensing I/O', async () => {
  membership.mockResolvedValue({ role: 'MEMBER' });
  expect(
    (
      await invoke(proxy, 'GET', { path: ['v1', 'manager', 'team-a', 'nodes'] })
    )._getStatusCode()
  ).toBe(200);
  expect(entitlement).not.toHaveBeenCalled();
});
it('retains Fleet team metadata and explicit secret revocation without a license', async () => {
  expect(
    (await invoke(team, 'GET', { teamId: 'team-a' }))._getStatusCode()
  ).toBe(200);
  expect(
    (await invoke(secret, 'DELETE', { teamId: 'team-a' }))._getStatusCode()
  ).toBe(200);
  expect(entitlement).not.toHaveBeenCalled();
});
it('treats secret GET as capability issuance and denies it without Ultimate', async () => {
  expect(
    (await invoke(secret, 'GET', { teamId: 'team-a' }))._getStatusCode()
  ).toBe(403);
  expect(global.fetch).not.toHaveBeenCalled();
});
it.each([null, { role: 'MEMBER' }])(
  'checks membership/RBAC before licensing',
  async (member) => {
    membership.mockResolvedValue(member);
    const res = await invoke(proxy, 'POST', {
      path: ['v1', 'manager', 'team-a', 'query', 'add'],
    });
    expect(res._getStatusCode()).toBe(403);
    expect(entitlement).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  }
);
it('binds membership to the team in the allowlisted path', async () => {
  membership.mockResolvedValue(null);
  await invoke(proxy, 'POST', {
    path: ['v1', 'manager', 'another-team', 'query', 'add'],
    teamId: 'team-a',
  });
  expect(membership).toHaveBeenCalledWith({
    where: { teamId_userId: { userId: 'user-a', teamId: 'another-team' } },
    select: { role: true },
  });
  expect(entitlement).not.toHaveBeenCalled();
});
it('cannot bypass licensing through the server mock branch', async () => {
  mockEnabled.mockReturnValue(true);
  expect(
    (
      await invoke(proxy, 'POST', {
        path: ['v1', 'manager', 'team-a', 'query', 'add'],
      })
    )._getStatusCode()
  ).toBe(403);
  expect(mockRequest).not.toHaveBeenCalled();
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  expect(
    (
      await invoke(proxy, 'POST', {
        path: ['v1', 'manager', 'team-a', 'query', 'add'],
      })
    )._getStatusCode()
  ).toBe(200);
  expect(mockRequest).toHaveBeenCalledTimes(1);
  expect(upstream).not.toHaveBeenCalled();
});
it('observes revocation on the next call while leaving the Fleet cookie intact', async () => {
  entitlement
    .mockResolvedValueOnce(paid('ULTIMATE'))
    .mockResolvedValueOnce(
      resolveEntitlement({ teamId: 'team-a', license: { status: 'revoked' } })
    );
  const query = { path: ['v1', 'manager', 'team-a', 'query', 'add'] };
  expect((await invoke(proxy, 'POST', query))._getStatusCode()).toBe(200);
  const denied = await invoke(proxy, 'POST', query);
  expect(denied._getStatusCode()).toBe(403);
  expect(denied._getHeaders()['Set-Cookie']).toBeUndefined();
  expect(upstream).toHaveBeenCalledTimes(1);
});
