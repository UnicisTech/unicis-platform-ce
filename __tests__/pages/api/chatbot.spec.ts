import chatbot from '@/pages/api/chatbot';
import aiAccess from '@/pages/api/teams/[slug]/ai-access';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement, type Entitlement } from '@/lib/licensing/policy';
import { openai } from '@/lib/chatbot';
import env from '@/lib/env';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findFirst: jest.fn() },
    subscription: { findUnique: jest.fn() },
  },
}));
jest.mock('../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../lib/chatbot', () => ({
  openai: { chat: { completions: { create: jest.fn() } } },
}));
jest.mock('../../../lib/env', () => ({
  __esModule: true,
  default: { ai: { model: 'test-model' } },
}));

const membership = prisma.teamMember.findFirst as jest.Mock;
const entitlement = getTeamEntitlement as jest.Mock;
const create = openai.chat.completions.create as jest.Mock;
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
const invoke = async (handler = chatbot, overrides = {}) => {
  const res = createMockRes();
  await handler(
    createMockReq({
      method: handler === chatbot ? 'POST' : 'GET',
      query: { slug: 'team-a' },
      body: [{ role: 'user', content: 'Hello' }],
      ...overrides,
    }),
    res
  );
  return res;
};
beforeEach(() => {
  jest.resetAllMocks();
  env.ai.model = 'test-model';
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
  membership.mockResolvedValue({ teamId: 'team-a', role: 'MEMBER' });
  entitlement.mockResolvedValue(paid());
  create.mockResolvedValue({
    choices: [{ message: { role: 'assistant', content: 'Test answer' } }],
  });
});

describe.each([
  ['chatbot', chatbot],
  ['metadata', aiAccess],
] as const)('%s authentication and scope', (_, handler) => {
  it.each([null, {}, { user: {} }])(
    'rejects incomplete sessions before any database or model access',
    async (session) => {
      (getSession as jest.Mock).mockResolvedValue(session);
      expect((await invoke(handler))._getStatusCode()).toBe(401);
      expect(membership).not.toHaveBeenCalled();
      expect(entitlement).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    }
  );
  it.each([undefined, '', ['team-a', 'team-b'], 'x'.repeat(257)])(
    'rejects invalid slugs',
    async (slug) => {
      expect(
        (await invoke(handler, { query: { slug } }))._getStatusCode()
      ).toBe(400);
      expect(membership).not.toHaveBeenCalled();
    }
  );
  it('denies nonmembers before looking up paid state', async () => {
    membership.mockResolvedValue(null);
    expect(
      (
        await invoke(handler, {
          query: { slug: 'another-team', teamId: 'team-a', tier: 'ULTIMATE' },
        })
      )._getStatusCode()
    ).toBe(403);
    expect(membership).toHaveBeenCalledWith({
      where: { userId: 'user-a', team: { slug: 'another-team' } },
      select: { teamId: true, role: true },
    });
    expect(entitlement).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it('fails closed on membership storage failure without disclosing details', async () => {
    membership.mockRejectedValue(new Error('TEST_ONLY_PRIVATE_DATABASE_URL'));
    const res = await invoke(handler);
    expect(res._getStatusCode()).toBe(503);
    expect(JSON.stringify(res._getBody())).not.toContain('TEST_ONLY_PRIVATE');
    expect(create).not.toHaveBeenCalled();
  });
});

it.each(['PREMIUM', 'ULTIMATE'] as const)(
  'allows a verified %s license using the committed team',
  async (tier) => {
    entitlement.mockResolvedValue(paid(tier));
    const res = await invoke(chatbot, {
      query: { slug: 'team-a', tier: 'COMMUNITY', teamId: 'other' },
    });
    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({
      data: { response: { role: 'assistant', content: 'Test answer' } },
    });
    expect(entitlement).toHaveBeenCalledWith('team-a');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      max_tokens: 512,
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'test-model',
      temperature: 0,
    });
    expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
  }
);
it.each(['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'])(
  'preserves existing %s team access to AI',
  async (role) => {
    membership.mockResolvedValue({ teamId: 'team-a', role });
    expect((await invoke())._getStatusCode()).toBe(200);
  }
);
it.each([
  'unverified',
  'invalid',
  'revoked',
  'expired',
  'clock-error',
  'grace-exhausted',
] as const)(
  'makes no model call with %s state regardless of billing or caller tier',
  async (status) => {
    entitlement.mockResolvedValue({
      ...resolveEntitlement({ teamId: 'team-a' }),
      status,
    });
    const res = await invoke(chatbot, {
      query: { slug: 'team-a', plan: 'ULTIMATE' },
    });
    expect(res._getStatusCode()).toBe(403);
    expect(res._getBody()).toEqual({
      error: {
        code: 'LICENSE_REQUIRED',
        requiredTier: 'PREMIUM',
        message: 'ai-license-required',
      },
    });
    expect(create).not.toHaveBeenCalled();
    expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
  }
);
it('allows verified grace but blocks the next request after committed revocation', async () => {
  entitlement
    .mockResolvedValueOnce({ ...paid(), status: 'grace' } satisfies Entitlement)
    .mockResolvedValueOnce(
      resolveEntitlement({ teamId: 'team-a', license: { status: 'revoked' } })
    );
  expect((await invoke())._getStatusCode()).toBe(200);
  expect((await invoke())._getStatusCode()).toBe(403);
  expect(create).toHaveBeenCalledTimes(1);
});
it('denies an invalid stored role before license lookup', async () => {
  membership.mockResolvedValue({ teamId: 'team-a', role: 'INVALID_ROLE' });
  expect((await invoke())._getStatusCode()).toBe(403);
  expect(entitlement).not.toHaveBeenCalled();
});
it.each([{}, [], [{ content: '  ' }]])(
  'rejects an empty conversation without inference',
  async (body) => {
    expect((await invoke(chatbot, { body }))._getStatusCode()).toBe(400);
    expect(create).not.toHaveBeenCalled();
  }
);
it('preserves message normalization and the response contract', async () => {
  const res = await invoke(chatbot, {
    body: [
      { role: 'system', content: 'System' },
      { role: 'assistant', content: [{ text: 'Previous answer' }] },
      { role: 'user', content: [{ type: 'text', text: 'Next question' }] },
      { content: '' },
    ],
  });
  expect(res._getStatusCode()).toBe(200);
  expect(create.mock.calls[0][0].messages).toEqual([
    { role: 'system', content: 'System' },
    { role: 'assistant', content: 'Previous answer' },
    { role: 'user', content: 'Next question' },
  ]);
});
it('does not leak provider error messages', async () => {
  create.mockRejectedValue(new Error('TEST_ONLY_PRIVATE_PROVIDER_TOKEN'));
  const res = await invoke();
  expect(res._getStatusCode()).toBe(503);
  expect(JSON.stringify(res._getBody())).not.toContain('TEST_ONLY_PRIVATE');
});
it('rejects unsupported methods with the correct Allow header', async () => {
  const res = await invoke(chatbot, { method: 'GET' });
  expect(res._getStatusCode()).toBe(405);
  expect(res._getHeaders().Allow).toBe('POST');
  expect(create).not.toHaveBeenCalled();
});
it('returns only safe access metadata and never invokes inference', async () => {
  const res = await invoke(aiAccess);
  expect(res._getStatusCode()).toBe(200);
  expect(res._getBody().data).toEqual({
    teamId: 'team-a',
    tier: 'PREMIUM',
    status: 'verified',
    canExecute: true,
    expiresAt: expect.any(String),
    graceUntil: null,
  });
  expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
  expect(res._getHeaders().Vary).toBe('Cookie');
  expect(create).not.toHaveBeenCalled();
});
it('exposes a safe Community status even when no license is available', async () => {
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  const res = await invoke(aiAccess);
  expect(res._getStatusCode()).toBe(200);
  expect(res._getBody().data.canExecute).toBe(false);
});
