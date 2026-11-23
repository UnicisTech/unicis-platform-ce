/** @jest-environment node */
import hasPlan from '@/pages/api/has-plan';
import metadata from '@/pages/api/teams/[slug]/entitlement';
import teamsHandler from '@/pages/api/teams';
import billingHandler from '@/pages/api/teams/[slug]/billing';
import { getTeamAccess } from '@/lib/teams';
import { getTeamEntitlementView } from '@/lib/licensing/view';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { getTeamMember, getTeams, throwIfNoTeamAccess } from '@/models/team';
import { throwIfNotAllowed } from '@/models/user';
import {
  changeSubscription,
  isTeamHasSubscription,
  addInitialPayment,
} from '@/models/subscription';
import { sendSubscriptionRequest } from '@/lib/email/sendSubscriptionRequest';
import { isAllowed } from '@/lib/permissions';
import env from '@/lib/env';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findUnique: jest.fn(), findFirst: jest.fn() },
    subscription: { findUnique: jest.fn() },
  },
}));
jest.mock('../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../models/team', () => ({
  getTeamMember: jest.fn(),
  getTeams: jest.fn(),
  throwIfNoTeamAccess: jest.fn(),
}));
jest.mock('../../../models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('../../../models/subscription', () => ({
  changeSubscription: jest.fn(),
  isTeamHasSubscription: jest.fn(),
  addInitialPayment: jest.fn(),
  addSubscription: jest.fn(),
}));
jest.mock('../../../lib/email/sendSubscriptionRequest', () => ({
  sendSubscriptionRequest: jest.fn(),
}));
jest.mock('../../../lib/metrics', () => ({ recordMetric: jest.fn() }));
jest.mock('../../../lib/matomo/server', () => ({
  trackServerEvent: jest.fn(),
}));
jest.mock('../../../lib/env', () => ({
  __esModule: true,
  default: {
    teamFeatures: {
      sso: true,
      dsync: true,
      webhook: true,
      apiKey: true,
      auditLog: true,
    },
  },
}));
const entitlement = getTeamEntitlement as jest.Mock;
const team = {
  id: 'team-a',
  slug: 'team-a',
  name: 'Test team',
  properties: {},
  createdAt: new Date(0),
  subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
};
const member = {
  teamId: 'team-a',
  role: 'ADMIN',
  team,
  user: { id: 'user-a' },
};
const paid = (tier: 'PREMIUM' | 'ULTIMATE', teamId = 'team-a') =>
  resolveEntitlement({
    teamId,
    hostingType: 'saas',
    license: {
      status: 'verified',
      snapshot: {
        teamId,
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: Date.now() - 1000,
        expiresAtMs: Date.now() + 60000,
      },
    },
    onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
  });
const invoke = async (
  handler: typeof hasPlan,
  method = 'GET',
  body: unknown = {},
  query: Record<string, string | string[]> = { slug: 'team-a' }
) => {
  const res = createMockRes();
  await handler(createMockReq({ method, body, query }), res);
  return res;
};
beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(env.teamFeatures, {
    sso: true,
    dsync: true,
    webhook: true,
    apiKey: true,
    auditLog: true,
  });
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
  (getTeamMember as jest.Mock).mockResolvedValue(member);
  (getTeams as jest.Mock).mockResolvedValue([
    { ...team, _count: { members: 1 } },
  ]);
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(member);
  (throwIfNotAllowed as jest.Mock).mockImplementation((m, resource, action) => {
    if (!isAllowed(m.role, resource, action))
      throw Object.assign(new Error('Forbidden'), { status: 403 });
  });
  (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue({
    id: 'member-a',
    role: 'ADMIN',
  });
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
    teamId: 'team-a',
    role: 'ADMIN',
  });
  entitlement.mockImplementation(async (teamId) =>
    resolveEntitlement({ teamId })
  );
  (isTeamHasSubscription as jest.Mock).mockResolvedValue({ id: 'billing-a' });
  (sendSubscriptionRequest as jest.Mock).mockResolvedValue({
    data: { id: 'TEST_ONLY_EMAIL_RESPONSE' },
  });
  (changeSubscription as jest.Mock).mockResolvedValue({
    id: 'billing-a',
    plan: 'PREMIUM',
    status: 'PENDING',
  });
});

it.each(['COMMUNITY', 'PREMIUM', 'ULTIMATE'] as const)(
  'uses the verified %s tier for the legacy plan response',
  async (tier) => {
    if (tier !== 'COMMUNITY') entitlement.mockResolvedValue(paid(tier));
    const res = await invoke(hasPlan, 'POST', {
      teamId: 'team-a',
      plan: 'PREMIUM',
    });
    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({
      hasPlan: tier !== 'COMMUNITY',
      currentPlan: tier,
    });
    expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
    expect(res._getHeaders()).toMatchObject({
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie',
    });
  }
);
it('preserves the Premium/Ultimate hierarchy and base Community query without billing', async () => {
  entitlement.mockResolvedValue(paid('PREMIUM'));
  expect(
    (
      await invoke(hasPlan, 'POST', { teamId: 'team-a', plan: 'ULTIMATE' })
    )._getBody().hasPlan
  ).toBe(false);
  expect(
    (
      await invoke(hasPlan, 'POST', { teamId: 'team-a', plan: 'COMMUNITY' })
    )._getBody().hasPlan
  ).toBe(true);
});
it.each([
  'expired',
  'revoked',
  'invalid',
  'unverified',
  'grace-exhausted',
] as const)('does not grant a paid plan under %s state', async (status) => {
  entitlement.mockResolvedValue({
    ...resolveEntitlement({ teamId: 'team-a' }),
    status,
  });
  expect(
    (
      await invoke(hasPlan, 'POST', { teamId: 'team-a', plan: 'PREMIUM' })
    )._getBody()
  ).toEqual({ hasPlan: false, currentPlan: 'COMMUNITY' });
});
it.each([
  { teamId: 'team-a', plan: '__proto__' },
  { teamId: 'team-a', plan: 'premium' },
  { teamId: [], plan: 'PREMIUM' },
  { teamId: '', plan: 'PREMIUM' },
  null,
])(
  'rejects invalid plan queries before membership/license reads',
  async (body) => {
    expect((await invoke(hasPlan, 'POST', body))._getStatusCode()).toBe(400);
    expect(prisma.teamMember.findUnique).not.toHaveBeenCalled();
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it('does not disclose another team’s tier', async () => {
  (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue(null);
  const res = await invoke(hasPlan, 'POST', {
    teamId: 'other-team',
    plan: 'ULTIMATE',
  });
  expect(res._getStatusCode()).toBe(403);
  expect(res._getBody().currentPlan).toBeUndefined();
  expect(entitlement).not.toHaveBeenCalled();
});
it('requires a real session and POST for the legacy plan query', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect(
    (
      await invoke(hasPlan, 'POST', { teamId: 'team-a', plan: 'PREMIUM' })
    )._getStatusCode()
  ).toBe(401);
  const res = await invoke(hasPlan, 'GET');
  expect(res._getStatusCode()).toBe(405);
  expect(res._getHeaders().Allow).toBe('POST');
  expect(entitlement).not.toHaveBeenCalled();
});
it.each(['ADMIN', 'OWNER', 'MEMBER', 'AUDITOR'])(
  'exposes only safe licensed display data to a current %s',
  async (role) => {
    (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
      teamId: 'team-a',
      role,
    });
    entitlement.mockResolvedValue(paid('PREMIUM'));
    const res = await invoke(metadata);
    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody().data).toEqual({
      teamId: 'team-a',
      tier: 'PREMIUM',
      status: 'verified',
      expiresAt: expect.any(String),
      graceUntil: null,
    });
    expect(res._getHeaders()).toMatchObject({
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie',
    });
    expect(prisma.teamMember.findFirst).toHaveBeenCalledWith({
      where: { userId: 'user-a', team: { slug: 'team-a' } },
      select: { teamId: true, role: true },
    });
  }
);
it('rejects metadata without membership before resolving a license', async () => {
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue(null);
  expect((await invoke(metadata))._getStatusCode()).toBe(403);
  expect(entitlement).not.toHaveBeenCalled();
});
it('validates metadata session, slug and method', async () => {
  expect((await invoke(metadata, 'POST'))._getStatusCode()).toBe(405);
  expect(
    (await invoke(metadata, 'GET', {}, { slug: ['team-a'] }))._getStatusCode()
  ).toBe(400);
  (getSession as jest.Mock).mockResolvedValue(null);
  expect((await invoke(metadata))._getStatusCode()).toBe(401);
  expect(entitlement).not.toHaveBeenCalled();
});
it('does not expose storage/provider details in display metadata', async () => {
  (prisma.teamMember.findFirst as jest.Mock).mockRejectedValue(
    new Error('TEST_ONLY_PRIVATE_DETAIL')
  );
  const res = await invoke(metadata);
  expect(res._getStatusCode()).toBe(503);
  expect(res._getBody()).toEqual({
    error: { message: 'entitlement-unavailable' },
  });
});
it('projects only the documented view fields from trusted runtime state', async () => {
  entitlement.mockResolvedValue({
    ...paid('PREMIUM'),
    keyCiphertext: 'TEST_ONLY_SECRET',
    verifiedToken: 'TEST_ONLY_PROOF',
  });
  expect(Object.keys(await getTeamEntitlementView('team-a')).sort()).toEqual(
    ['teamId', 'tier', 'status', 'expiresAt', 'graceUntil'].sort()
  );
});
it('returns a licensed SSR plan independent of billing and deployment flags independent of tier', async () => {
  entitlement.mockResolvedValue(paid('PREMIUM'));
  env.teamFeatures.sso = false;
  env.teamFeatures.webhook = false;
  const res = createMockRes();
  const access = await getTeamAccess(createMockReq(), res, { slug: 'team-a' });
  expect(access?.plan).toBe('PREMIUM');
  expect(access?.entitlement.tier).toBe('PREMIUM');
  expect(access?.teamFeatures).toEqual({
    ...env.teamFeatures,
    incidentManagement: true,
    policyHub: true,
    compliancePortal: true,
  });
  expect(access?.teamFeatures).not.toBe(env.teamFeatures);
  expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
});
it.each(['invalid-role', 'cross-team', 'not-found'])(
  'denies %s SSR access before license resolution',
  async (kind) => {
    if (kind === 'not-found')
      (getTeamMember as jest.Mock).mockRejectedValue({ code: 'P2025' });
    else
      (getTeamMember as jest.Mock).mockResolvedValue({
        ...member,
        ...(kind === 'cross-team'
          ? { teamId: 'other-team' }
          : { role: 'UNKNOWN' }),
      });
    expect(
      await getTeamAccess(createMockReq(), createMockRes(), { slug: 'team-a' })
    ).toBeNull();
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it('rejects array slugs before querying membership for SSR', async () => {
  expect(
    await getTeamAccess(createMockReq(), createMockRes(), { slug: ['team-a'] })
  ).toBeNull();
  expect(getTeamMember).not.toHaveBeenCalled();
});
it('enriches only the current session’s team list and preserves commercial rows separately', async () => {
  entitlement.mockResolvedValue(paid('PREMIUM'));
  const res = await invoke(teamsHandler, 'GET', {}, { userId: 'other-user' });
  expect(getTeams).toHaveBeenCalledWith('user-a');
  expect(res._getBody().data[0]).toMatchObject({
    subscription: { plan: 'ULTIMATE' },
    entitlement: { teamId: 'team-a', tier: 'PREMIUM' },
  });
});
it('requires a session before fetching the team list', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect((await invoke(teamsHandler))._getStatusCode()).toBe(401);
  expect(getTeams).not.toHaveBeenCalled();
});
it('preserves the annual manual billing request and does not call licensing to grant access', async () => {
  expect(
    (
      await invoke(billingHandler, 'POST', {
        subscription: 'PREMIUM',
        billingPeriod: 'annual',
        email: 'billing@example.invalid',
      })
    )._getStatusCode()
  ).toBe(200);
  expect(changeSubscription).toHaveBeenCalledWith(
    'team-a',
    'PREMIUM',
    'PENDING',
    true
  );
  expect(addInitialPayment).toHaveBeenCalled();
  expect(entitlement).not.toHaveBeenCalled();
});
it.each([
  { subscription: 'OTHER', billingPeriod: 'annual' },
  { subscription: 'PREMIUM', billingPeriod: 'weekly' },
])(
  'rejects an invalid billing plan/period before email or writes',
  async (body) => {
    expect((await invoke(billingHandler, 'POST', body))._getStatusCode()).toBe(
      400
    );
    expect(sendSubscriptionRequest).not.toHaveBeenCalled();
    expect(changeSubscription).not.toHaveBeenCalled();
  }
);
