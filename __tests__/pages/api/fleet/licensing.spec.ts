/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from 'next';
import bootstrap from '../../../../pages/api/fleet/bootstrap';
import connect from '../../../../pages/api/fleet/connect';
import enroll from '../../../../pages/api/fleet/enroll';
import complete from '../../../../pages/api/fleet/enroll/complete';
import verify from '../../../../pages/api/fleet/enroll/verify';
import secret from '../../../../pages/api/fleet/secret';
import fleetTeam from '../../../../pages/api/fleet/team';
import ensureSecret from '../../../../pages/api/fleet/ensure-secret';
import syncMember from '../../../../pages/api/fleet/sync-member';
import connection from '../../../../pages/api/fleet/connection';
import assetAccess from '../../../../pages/api/teams/[slug]/asset-access';
import checkPlan from '../../../../pages/api/check-plan';
import { prisma } from '../../../../lib/prisma';
import { getSession } from '../../../../lib/session';
import { getTeamEntitlement } from '../../../../lib/licensing/access';
import { resolveEntitlement } from '../../../../lib/licensing/policy';
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';

jest.mock('../../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findFirst: jest.fn(), findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    team: { findFirst: jest.fn(), findUnique: jest.fn() },
    subscription: { findUnique: jest.fn() },
    fleetEnrollment: {
      findUnique: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
    },
    fleetConnection: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));
jest.mock('../../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../../lib/email/sendFleetEnrollEmail', () => ({
  sendFleetEnrollEmail: jest.fn(),
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: jest.fn(),
}));

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const user = {
  id: 'user-a',
  email: 'admin@example.invalid',
  name: 'Test administrator',
};
const team = { id: 'team-a', slug: 'team-a', name: 'Test team' };
const pending = {
  id: 'pending-a',
  teamId: team.id,
  userId: user.id,
  token: 'TEST_ONLY_TOKEN',
  user,
  team,
  status: 'PENDING',
  expiresAt: new Date(Date.now() + 3600000),
};
const at = Date.UTC(2026, 10, 13, 12);
const paid = (tier: 'PREMIUM' | 'ULTIMATE') =>
  resolveEntitlement({
    teamId: team.id,
    hostingType: 'saas',
    nowMs: at,
    license: {
      status: 'verified',
      snapshot: {
        teamId: team.id,
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: at,
        expiresAtMs: at + 86400000,
      },
    },
    onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
  });
type Handler = (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>;
const routes: {
  name: string;
  handler: Handler;
  request: Partial<NextApiRequest>;
  callback?: boolean;
}[] = [
  {
    name: 'bootstrap',
    handler: bootstrap,
    request: { body: { teamId: team.id, password: 'TEST_ONLY_PASSWORD' } },
  },
  {
    name: 'invitation',
    handler: enroll,
    request: { body: { teamId: team.id, email: user.email } },
  },
  {
    name: 'secret GET (credential issuance)',
    handler: secret,
    request: { method: 'GET', query: { teamId: team.id } },
  },
  {
    name: 'ensure-secret',
    handler: ensureSecret,
    request: { body: { teamId: team.id } },
  },
  {
    name: 'sync-member',
    handler: syncMember,
    request: { body: { teamId: team.id } },
  },
  {
    name: 'reconnect',
    handler: connection,
    request: { body: { teamId: team.id, action: 'reconnect' } },
  },
  {
    name: 'pending completion',
    handler: complete,
    request: {
      body: { token: pending.token, fleetPassword: 'TEST_ONLY_PASSWORD' },
    },
    callback: true,
  },
  {
    name: 'service enrollment callback',
    handler: verify,
    request: {
      body: { token: pending.token },
      headers: { 'x-fleet-secret': 'TEST_ONLY_CALLBACK' },
    },
    callback: true,
  },
];
let role = 'ADMIN';
const originalFetch = global.fetch;
let info: jest.SpyInstance, error: jest.SpyInstance;
const oldConfig = {
  FLEET_API_URL: process.env.FLEET_API_URL,
  FLEET_SERVICE_TOKEN: process.env.FLEET_SERVICE_TOKEN,
  FLEET_SERVICE_SECRET: process.env.FLEET_SERVICE_SECRET,
};
beforeAll(() => {
  info = jest.spyOn(console, 'log').mockImplementation(() => {});
  error = jest.spyOn(console, 'error').mockImplementation(() => {});
});
beforeEach(() => {
  jest.clearAllMocks();
  role = 'ADMIN';
  Object.assign(process.env, {
    FLEET_API_URL: 'https://fleet.example.test',
    FLEET_SERVICE_TOKEN: 'TEST_ONLY_SERVICE',
    FLEET_SERVICE_SECRET: 'TEST_ONLY_CALLBACK',
  });
  (getSession as jest.Mock).mockResolvedValue({ user });
  (getTeamEntitlement as jest.Mock).mockResolvedValue(
    resolveEntitlement({ teamId: team.id })
  );
  db.teamMember.findUnique.mockImplementation(async ({ where }) =>
    where.teamId_userId.teamId === team.id ? { role } : null
  );
  db.teamMember.findFirst.mockImplementation(async ({ where }) => {
    const id = where.teamId ?? where.team?.slug;
    return id === team.id && (!where.role?.in || where.role.in.includes(role))
      ? { role, teamId: team.id, user, team }
      : null;
  });
  db.user.findUnique.mockResolvedValue(user);
  db.team.findFirst.mockResolvedValue(team);
  db.team.findUnique.mockResolvedValue(team);
  db.subscription.findUnique.mockResolvedValue({
    plan: 'ULTIMATE',
    status: 'ACTIVE',
  });
  db.fleetEnrollment.findUnique.mockImplementation(async ({ where }) =>
    where.token ? pending : null
  );
  db.fleetEnrollment.update.mockResolvedValue(pending);
  db.fleetEnrollment.upsert.mockResolvedValue(pending);
  db.fleetConnection.findUnique.mockResolvedValue({ status: 'CONNECTED' });
  db.fleetConnection.upsert.mockResolvedValue({ status: 'DISCONNECTED' });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      id: 'TEST_ONLY_SECRET_ID',
      secret: 'TEST_ONLY_SECRET',
      fleet_access: { secret_key: 'TEST_ONLY_FLEET_KEY' },
    }),
  });
});
afterAll(() => {
  global.fetch = originalFetch;
  info.mockRestore();
  error.mockRestore();
  for (const [key, value] of Object.entries(oldConfig)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
const call = async (route: (typeof routes)[number]) => {
  const res = createMockRes();
  await route.handler(
    createMockReq({
      method: 'POST',
      cookies: { 'unicis-fleet-access-token': 'TEST_ONLY_COOKIE' },
      ...route.request,
    }),
    res
  );
  return res;
};
describe.each(routes)('$name', (route) => {
  it.each(['community', 'premium', 'revoked', 'expired'] as const)(
    'rejects %s before any Fleet request or state change',
    async (state) => {
      const entitlement =
        state === 'premium'
          ? paid('PREMIUM')
          : resolveEntitlement({
              teamId: team.id,
              license: state === 'community' ? undefined : { status: state },
            });
      (getTeamEntitlement as jest.Mock).mockResolvedValue(entitlement);
      const res = await call(route);
      expect(res._getStatusCode()).toBe(403);
      expect(res._getBody()).toMatchObject({
        error: { code: 'LICENSE_REQUIRED', requiredTier: 'ULTIMATE' },
      });
      expect(global.fetch).not.toHaveBeenCalled();
      expect(db.fleetEnrollment.update).not.toHaveBeenCalled();
      expect(db.fleetEnrollment.upsert).not.toHaveBeenCalled();
      expect(db.fleetConnection.upsert).not.toHaveBeenCalled();
    }
  );
  if (!route.callback)
    it('rejects no session before reading license state', async () => {
      (getSession as jest.Mock).mockResolvedValue(null);
      expect((await call(route))._getStatusCode()).toBe(401);
      expect(getTeamEntitlement).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  it('rejects missing/currently removed membership before reading license state', async () => {
    db.teamMember.findUnique.mockResolvedValue(null);
    db.teamMember.findFirst.mockResolvedValue(null);
    expect((await call(route))._getStatusCode()).toBe(403);
    expect(getTeamEntitlement).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
it('allows licensed credential issuance and persists no new local state', async () => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));
  const res = await call(routes[2]);
  expect(res._getStatusCode()).toBe(200);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(db.fleetEnrollment.update).not.toHaveBeenCalled();
});
it.each([
  ['order', '/secret'],
  ['renew', '/secret/renew'],
])(
  'sends a licensed secret %s request without following redirects',
  async (action, path) => {
    process.env.FLEET_API_URL = 'https://fleet.example.test/fleet-root/';
    (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));

    const res = await call({
      name: action,
      handler: secret,
      request: { body: { teamId: team.id, action } },
    });

    expect(res._getStatusCode()).toBe(200);
    expect(global.fetch).toHaveBeenCalledWith(
      `https://fleet.example.test/fleet-root/api/v1/fleet/teams/${team.id}${path}`,
      expect.objectContaining({ method: 'POST', redirect: 'manual' })
    );
  }
);
it('keeps Fleet team lookup and creation on the configured API', async () => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));
  const lookup = await call({
    name: 'Fleet team lookup',
    handler: fleetTeam,
    request: { method: 'GET', query: { teamId: team.id } },
  });
  const creation = await call({
    name: 'Fleet team creation',
    handler: fleetTeam,
    request: { body: { teamId: team.id, name: 'Untrusted name' } },
  });

  expect(lookup._getStatusCode()).toBe(200);
  expect(creation._getStatusCode()).toBe(200);
  expect(global.fetch).toHaveBeenNthCalledWith(
    1,
    `https://fleet.example.test/api/v1/team/${team.id}`,
    expect.objectContaining({ method: 'GET', redirect: 'manual' })
  );
  expect(global.fetch).toHaveBeenNthCalledWith(
    2,
    'https://fleet.example.test/api/v1/team/create',
    expect.objectContaining({
      method: 'POST',
      redirect: 'manual',
      body: JSON.stringify({ id: team.id, name: team.name }),
    })
  );
});
it.each([
  {
    name: 'secret order',
    handler: secret,
    request: { body: { teamId: '..', action: 'order' } },
  },
  {
    name: 'Fleet team lookup',
    handler: fleetTeam,
    request: { method: 'GET', query: { teamId: '..' } },
  },
])(
  'rejects an invalid team identifier before sending a $name request',
  async (route) => {
    const res = await call(route);
    expect(res._getStatusCode()).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  }
);
it('allows a valid member capability to complete pending enrollment', async () => {
  role = 'MEMBER';
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));
  const res = await call(routes[6]);
  expect(res._getStatusCode()).toBe(200);
  expect(db.fleetEnrollment.update).toHaveBeenCalled();
});
it('rejects cross-team secret access even with an Ultimate license and a Fleet cookie', async () => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));
  const res = await call({
    ...routes[2],
    request: { method: 'GET', query: { teamId: 'other-team' } },
  });
  expect(res._getStatusCode()).toBe(403);
  expect(getTeamEntitlement).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});
it('does not let a member sync another user', async () => {
  role = 'MEMBER';
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid('ULTIMATE'));
  const res = await call({
    ...routes[4],
    request: { body: { teamId: team.id, userId: 'other-user' } },
  });
  expect(res._getStatusCode()).toBe(403);
  expect(getTeamEntitlement).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});
it('retains status and explicit disconnect after license loss, without automatic changes on reads', async () => {
  let res = await call({
    name: 'connection status',
    handler: connection,
    request: { method: 'GET', query: { teamId: team.id } },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(db.fleetConnection.upsert).not.toHaveBeenCalled();
  res = await call({
    name: 'disconnect',
    handler: connection,
    request: { body: { teamId: team.id, action: 'disconnect' } },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(db.fleetConnection.upsert).toHaveBeenCalledTimes(1);
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});
it('retains explicit secret revocation without a paid license', async () => {
  const res = await call({
    name: 'revoke secret',
    handler: secret,
    request: { method: 'DELETE', query: { teamId: team.id } },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(global.fetch).toHaveBeenCalled();
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});
it('publishes only safe read-only state to a member without requiring a paid license', async () => {
  role = 'MEMBER';
  const res = createMockRes();
  await assetAccess(createMockReq({ query: { slug: team.slug } }), res);
  expect(res._getStatusCode()).toBe(200);
  expect(res._getBody()).toMatchObject({
    data: {
      canRead: true,
      canReadSettings: false,
      canWrite: false,
      licensed: false,
      tier: 'COMMUNITY',
    },
  });
  expect(global.fetch).not.toHaveBeenCalled();
});
it('does not let billing state grant the legacy check-plan compatibility response', async () => {
  const res = createMockRes();
  await checkPlan(
    createMockReq({ method: 'POST', body: { slug: team.slug } }),
    res
  );
  expect(res._getStatusCode()).toBe(403);
  expect(res._getBody().hasPlan).toBe(false);
  expect(db.subscription.findUnique).not.toHaveBeenCalled();
});
it('authenticates the service callback before loading any capability or license', async () => {
  const res = await call({
    ...routes[7],
    request: {
      headers: { 'x-fleet-secret': 'WRONG' },
      body: { token: pending.token },
    },
  });
  expect(res._getStatusCode()).toBe(401);
  expect(db.fleetEnrollment.findUnique).not.toHaveBeenCalled();
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});

it('does not run an unscoped identity query when the connect session is missing', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  const res = createMockRes();
  await connect(createMockReq({ method: 'PUT' }), res);
  expect(res._getStatusCode()).toBe(401);
  expect(db.user.findUnique).not.toHaveBeenCalled();
});

it('keeps identity access scoped to the authenticated subject without a paid license', async () => {
  const res = createMockRes();
  await connect(
    createMockReq({ method: 'PUT', body: { userId: 'another-user' } }),
    res
  );
  expect(res._getStatusCode()).toBe(200);
  expect(db.user.findUnique.mock.calls[0][0].where).toEqual({ id: user.id });
  expect(db.user.findUnique.mock.calls[0][0].select.password).toBeUndefined();
  expect(res._getBody().data.id).toBe(user.id);
  expect(getTeamEntitlement).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

it('does not substitute another account for a deleted session subject', async () => {
  db.user.findUnique.mockResolvedValue(null);
  const res = createMockRes();
  await connect(createMockReq({ method: 'PUT' }), res);
  expect(res._getStatusCode()).toBe(404);
  expect(res._getBody().data).toBeUndefined();
});
