import keys from '@/pages/api/teams/[slug]/api-keys';
import revoke from '@/pages/api/teams/[slug]/api-keys/[apiKeyId]';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import { hashApiKey } from '@/models/apiKey';
import { recordMetric } from '@/lib/metrics';
import env from '@/lib/env';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findFirst: jest.fn() },
    apiKey: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
    },
    subscription: { findUnique: jest.fn() },
  },
}));
jest.mock('../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../lib/metrics', () => ({ recordMetric: jest.fn() }));
jest.mock('../../../lib/env', () => ({
  __esModule: true,
  default: { teamFeatures: { apiKey: true } },
}));

const memberQuery = prisma.teamMember.findFirst as jest.Mock;
const findKey = prisma.apiKey.findUnique as jest.Mock;
const listKeys = prisma.apiKey.findMany as jest.Mock;
const createKey = prisma.apiKey.create as jest.Mock;
const deleteKeys = prisma.apiKey.deleteMany as jest.Mock;
const entitlement = getTeamEntitlement as jest.Mock;
const bearer = 'TEST_ONLY_EXISTING_API_CREDENTIAL';
const metadata = {
  id: 'key-a',
  name: 'Existing key',
  teamId: 'team-a',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  expiresAt: null,
  lastUsedAt: null,
};
const paid = (tier: 'PREMIUM' | 'ULTIMATE' = 'PREMIUM') =>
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
const invoke = async (method = 'GET', overrides = {}) => {
  const res = createMockRes();
  await (method === 'DELETE' ? revoke : keys)(
    createMockReq({
      method,
      query: { slug: 'team-a', apiKeyId: 'key-a' },
      body: { name: 'New key' },
      ...overrides,
    }),
    res
  );
  return res;
};
beforeEach(() => {
  jest.resetAllMocks();
  env.teamFeatures.apiKey = true;
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
  memberQuery.mockResolvedValue({
    teamId: 'team-a',
    role: 'ADMIN',
    userId: 'user-a',
    user: { id: 'user-a' },
  });
  findKey.mockResolvedValue({
    ...metadata,
    hashedKey: hashApiKey(bearer),
    team: { id: 'team-a', slug: 'team-a' },
  });
  listKeys.mockResolvedValue([metadata]);
  createKey.mockResolvedValue({ id: 'new-key' });
  deleteKeys.mockResolvedValue({ count: 1 });
  entitlement.mockResolvedValue(paid());
});

describe.each(['GET', 'POST', 'DELETE'])('%s authorization', (method) => {
  it('rejects an absent session before database access', async () => {
    (getSession as jest.Mock).mockResolvedValue(null);
    expect((await invoke(method))._getStatusCode()).toBe(401);
    expect(memberQuery).not.toHaveBeenCalled();
    expect(entitlement).not.toHaveBeenCalled();
    expect(createKey).not.toHaveBeenCalled();
    expect(deleteKeys).not.toHaveBeenCalled();
  });
  it('rejects outsiders without looking up license or keys', async () => {
    memberQuery.mockResolvedValue(null);
    expect((await invoke(method))._getStatusCode()).toBe(403);
    expect(memberQuery).toHaveBeenCalledWith({
      where: { userId: 'user-a', team: { slug: 'team-a' } },
      select: { teamId: true, role: true },
    });
    expect(entitlement).not.toHaveBeenCalled();
    expect(listKeys).not.toHaveBeenCalled();
  });
  it.each(['MEMBER', 'AUDITOR', 'INVALID_ROLE'])(
    'rejects %s before licensing',
    async (role) => {
      memberQuery.mockResolvedValue({ teamId: 'team-a', role });
      expect((await invoke(method))._getStatusCode()).toBe(403);
      expect(entitlement).not.toHaveBeenCalled();
      expect(createKey).not.toHaveBeenCalled();
      expect(deleteKeys).not.toHaveBeenCalled();
    }
  );
  it('honors the deployment disable switch even for a paid team', async () => {
    env.teamFeatures.apiKey = false;
    expect((await invoke(method))._getStatusCode()).toBe(404);
    expect(entitlement).not.toHaveBeenCalled();
    expect(memberQuery).not.toHaveBeenCalled();
  });
  it('does not fall back to a session for an invalid Bearer key', async () => {
    findKey.mockResolvedValue(null);
    expect(
      (
        await invoke(method, { headers: { authorization: `Bearer ${bearer}` } })
      )._getStatusCode()
    ).toBe(401);
    expect(getSession).not.toHaveBeenCalled();
    expect(entitlement).not.toHaveBeenCalled();
  });
});

it.each(['PREMIUM', 'ULTIMATE'] as const)(
  'creates a one-time secret only for verified %s',
  async (tier) => {
    entitlement.mockResolvedValue(paid(tier));
    const res = await invoke('POST', {
      body: { name: '  New key  ', teamId: 'other-team', plan: 'COMMUNITY' },
    });
    expect(res._getStatusCode()).toBe(201);
    const raw = res._getBody().data.apiKey;
    expect(raw).toMatch(/^[0-9a-f]{32}$/);
    expect(createKey).toHaveBeenCalledWith({
      data: {
        name: 'New key',
        hashedKey: hashApiKey(raw),
        team: { connect: { id: 'team-a' } },
      },
    });
    expect(entitlement).toHaveBeenCalledWith('team-a');
    expect(memberQuery.mock.invocationCallOrder[0]).toBeLessThan(
      entitlement.mock.invocationCallOrder[0]
    );
    expect(entitlement.mock.invocationCallOrder[0]).toBeLessThan(
      createKey.mock.invocationCallOrder[0]
    );
    expect(recordMetric).toHaveBeenCalledWith('apikey.created');
    expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
  }
);
it('accepts both the existing text body and parsed JSON used by MCP', async () => {
  expect(
    (
      await invoke('POST', { body: JSON.stringify({ name: 'Text client' }) })
    )._getStatusCode()
  ).toBe(201);
  expect(
    (await invoke('POST', { body: { name: 'JSON client' } }))._getStatusCode()
  ).toBe(201);
});
it.each([
  'unverified',
  'invalid',
  'expired',
  'revoked',
  'clock-error',
  'grace-exhausted',
] as const)(
  'refuses creation for %s regardless of billing and caller plan',
  async (status) => {
    entitlement.mockResolvedValue({
      ...resolveEntitlement({ teamId: 'team-a' }),
      status,
    });
    const res = await invoke('POST', {
      body: { name: 'Key', tier: 'ULTIMATE', plan: 'ULTIMATE' },
    });
    expect(res._getStatusCode()).toBe(403);
    expect(res._getBody()).toEqual({
      error: {
        code: 'LICENSE_REQUIRED',
        requiredTier: 'PREMIUM',
        message: 'api-key-license-required',
      },
    });
    expect(createKey).not.toHaveBeenCalled();
    expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
    expect(recordMetric).not.toHaveBeenCalled();
  }
);
it('rechecks committed access on each creation and allows outage grace', async () => {
  entitlement
    .mockResolvedValueOnce({ ...paid(), status: 'grace' })
    .mockResolvedValueOnce(
      resolveEntitlement({ teamId: 'team-a', license: { status: 'revoked' } })
    );
  expect((await invoke('POST'))._getStatusCode()).toBe(201);
  expect((await invoke('POST'))._getStatusCode()).toBe(403);
  expect(createKey).toHaveBeenCalledTimes(1);
});
it('preserves OWNER access to business key management', async () => {
  memberQuery.mockResolvedValue({ teamId: 'team-a', role: 'OWNER' });
  expect((await invoke('POST'))._getStatusCode()).toBe(201);
});
it.each([
  null,
  {},
  [],
  { name: '' },
  { name: '  ' },
  { name: 42 },
  { name: 'x'.repeat(101) },
  'not-json',
])(
  'rejects invalid creation input without key generation or persistence',
  async (body) => {
    expect((await invoke('POST', { body }))._getStatusCode()).toBe(400);
    expect(entitlement).not.toHaveBeenCalled();
    expect(createKey).not.toHaveBeenCalled();
  }
);
it('returns safe metadata and revocation rights after license loss', async () => {
  entitlement.mockResolvedValue(
    resolveEntitlement({ teamId: 'team-a', license: { status: 'expired' } })
  );
  const res = await invoke();
  expect(res._getStatusCode()).toBe(200);
  expect(res._getBody().data).toEqual([
    {
      ...metadata,
      createdAt: metadata.createdAt.toISOString(),
      updatedAt: metadata.updatedAt.toISOString(),
    },
  ]);
  expect(res._getBody().access).toEqual({
    teamId: 'team-a',
    tier: 'COMMUNITY',
    status: 'expired',
    canRead: true,
    canCreate: false,
    canRevoke: true,
    expiresAt: null,
    graceUntil: null,
  });
  expect(listKeys.mock.calls[0][0].select.hashedKey).toBeUndefined();
  expect(JSON.stringify(res._getBody())).not.toContain(bearer);
  expect(JSON.stringify(res._getBody())).not.toContain(hashApiKey(bearer));
  expect(res._getHeaders().Vary).toBe('Cookie, Authorization');
});
it('keeps revocation available without even resolving the license', async () => {
  const res = await invoke('DELETE');
  expect(res._getStatusCode()).toBe(200);
  expect(deleteKeys).toHaveBeenCalledWith({
    where: { id: 'key-a', teamId: 'team-a' },
  });
  expect(entitlement).not.toHaveBeenCalled();
});
it('cannot revoke another team key by guessing its ID', async () => {
  deleteKeys.mockResolvedValue({ count: 0 });
  const res = await invoke('DELETE', {
    query: { slug: 'team-a', apiKeyId: 'key-from-team-b', teamId: 'team-b' },
  });
  expect(res._getStatusCode()).toBe(404);
  expect(deleteKeys).toHaveBeenCalledWith({
    where: { id: 'key-from-team-b', teamId: 'team-a' },
  });
  expect(recordMetric).not.toHaveBeenCalled();
});
it.each([undefined, '', ['key-a', 'key-b']])(
  'rejects invalid key IDs before deletion',
  async (apiKeyId) => {
    expect(
      (
        await invoke('DELETE', { query: { slug: 'team-a', apiKeyId } })
      )._getStatusCode()
    ).toBe(400);
    expect(deleteKeys).not.toHaveBeenCalled();
  }
);
it('applies the same creation license gate to actual Bearer authentication', async () => {
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  const headers = { authorization: `Bearer ${bearer}` };
  expect((await invoke('POST', { headers }))._getStatusCode()).toBe(403);
  expect(findKey).toHaveBeenCalledWith({
    where: { hashedKey: hashApiKey(bearer) },
    include: { team: true },
  });
  expect(memberQuery).toHaveBeenCalledWith({
    where: { teamId: 'team-a', role: 'ADMIN' },
    include: { user: true },
  });
  expect(createKey).not.toHaveBeenCalled();
  expect(getSession).not.toHaveBeenCalled();
});
it('permits licensed Bearer creation while retaining read/revoke after loss', async () => {
  const headers = { authorization: `Bearer ${bearer}` };
  expect((await invoke('POST', { headers }))._getStatusCode()).toBe(201);
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  expect((await invoke('GET', { headers }))._getStatusCode()).toBe(200);
  entitlement.mockClear();
  expect((await invoke('DELETE', { headers }))._getStatusCode()).toBe(200);
  expect(entitlement).not.toHaveBeenCalled();
});
it.each(['expired', 'wrong-team'])(
  'rejects a %s Bearer key before licensing',
  async (kind) => {
    findKey.mockResolvedValue({
      ...metadata,
      expiresAt: kind === 'expired' ? new Date(Date.now() - 1000) : null,
      team: { slug: kind === 'wrong-team' ? 'another-team' : 'team-a' },
    });
    expect(
      (
        await invoke('POST', { headers: { authorization: `Bearer ${bearer}` } })
      )._getStatusCode()
    ).toBe(401);
    expect(entitlement).not.toHaveBeenCalled();
    expect(createKey).not.toHaveBeenCalled();
  }
);
it('does not disclose internal storage errors', async () => {
  memberQuery.mockRejectedValue(new Error('TEST_ONLY_PRIVATE_DATABASE_URL'));
  const res = await invoke();
  expect(res._getStatusCode()).toBe(503);
  expect(JSON.stringify(res._getBody())).not.toContain('TEST_ONLY_PRIVATE');
});
it('rejects unsupported methods without issuing a key', async () => {
  const res = await invoke('PUT');
  expect(res._getStatusCode()).toBe(405);
  expect(res._getHeaders().Allow).toBe('GET, POST');
  expect(createKey).not.toHaveBeenCalled();
});
