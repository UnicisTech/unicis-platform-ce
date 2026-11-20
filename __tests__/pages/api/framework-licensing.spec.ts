import statusHandler from '@/pages/api/teams/[slug]/csc';
import controlsHandler from '@/pages/api/teams/[slug]/tasks/[taskNumber]/csc';
import selectionHandler from '@/pages/api/teams/[slug]/csc/iso';
import readHandler from '@/pages/api/teams/[slug]/csc/[iso]';
import metadataHandler from '@/pages/api/teams/[slug]/framework-access';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import { subscriptions } from '@/lib/subscriptions';
import { isAllowed } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import {
  getCscIso,
  getCscStatusesBySlugAndIso,
  setCscIso,
  setCscStatus,
  throwIfNoTeamAccess,
} from 'models/team';
import {
  addControlsToIssue,
  changeControlInIssue,
  removeControlsFromIssue,
} from 'models/csc';
import { throwIfNotAllowed } from 'models/user';
import {
  createMockReq,
  createMockRes,
  mockTeamMember,
} from '../../helpers/mockReqRes';
import type { ISO } from 'types';
import type { RoleType } from '@/lib/permissions';

jest.mock('models/team', () => ({
  throwIfNoTeamAccess: jest.fn(),
  setCscIso: jest.fn(),
  setCscStatus: jest.fn(),
  getCscIso: jest.fn(),
  getCscStatusesBySlugAndIso: jest.fn(),
}));
jest.mock('models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('models/csc', () => ({
  addControlsToIssue: jest.fn(),
  changeControlInIssue: jest.fn(),
  removeControlsFromIssue: jest.fn(),
}));
jest.mock('lib/licensing/access', () => ({ getTeamEntitlement: jest.fn() }));
jest.mock('lib/prisma', () => ({
  prisma: { teamMember: { findFirst: jest.fn() } },
}));
jest.mock('lib/session', () => ({ getSession: jest.fn() }));
const entitlement = getTeamEntitlement as jest.Mock;
const member = (role: RoleType = 'OWNER', iso: ISO[] = []) => ({
  ...mockTeamMember,
  role,
  team: {
    ...mockTeamMember.team,
    subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
    properties: { csc_iso: iso },
  },
});
const paid = (tier: 'PREMIUM' | 'ULTIMATE') =>
  resolveEntitlement({
    teamId: mockTeamMember.teamId,
    hostingType: 'saas',
    license: {
      status: 'verified',
      snapshot: {
        teamId: mockTeamMember.teamId,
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
  handler: typeof statusHandler,
  body: unknown,
  method = 'PUT',
  query: Record<string, string> = {}
) => {
  const req = createMockReq({
    method,
    query: { slug: 'test-team', taskNumber: '5', ...query },
    body,
  });
  const res = createMockRes();
  await handler(req, res);
  return res;
};
const controlBody = (ISO: ISO, operation = 'add') => ({
  ISO,
  operation,
  controls: operation === 'change' ? ['old', 'new'] : ['control'],
});
beforeEach(() => {
  jest.clearAllMocks();
  entitlement.mockResolvedValue(
    resolveEntitlement({ teamId: mockTeamMember.teamId })
  );
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(member());
  (throwIfNotAllowed as jest.Mock).mockImplementation(
    (member, resource, action) => {
      if (!isAllowed(member.role, resource, action))
        throw new Error('permission-denied');
    }
  );
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
    teamId: mockTeamMember.teamId,
    role: 'OWNER',
  });
  (getCscIso as jest.Mock).mockResolvedValue(['iso-2022']);
  (getCscStatusesBySlugAndIso as jest.Mock).mockResolvedValue({
    control: 'well-defined',
  });
});

it.each(['mvsp', 'gdpr'] as const)(
  'keeps %s status and task-control changes available on Community',
  async (framework) => {
    expect(
      (
        await invoke(statusHandler, {
          framework,
          control: 'control',
          value: 'planned',
        })
      )._getStatusCode()
    ).toBe(200);
    expect(
      (await invoke(controlsHandler, controlBody(framework)))._getStatusCode()
    ).toBe(200);
  }
);
it.each(
  subscriptions.ULTIMATE.avaliableISO.filter(
    (iso) => !subscriptions.COMMUNITY.avaliableISO.includes(iso)
  )
)(
  'rejects direct %s writes despite active Ultimate billing',
  async (framework) => {
    const res = await invoke(statusHandler, {
      framework,
      control: 'control',
      value: 'planned',
    });
    expect(res._getStatusCode()).toBe(403);
    expect(res._getBody().error).toMatchObject({
      code: 'LICENSE_REQUIRED',
      framework,
    });
    expect(setCscStatus).not.toHaveBeenCalled();
  }
);
it.each(['add', 'change', 'remove'])(
  'blocks %s of paid task controls before mutation',
  async (operation) => {
    const res = await invoke(
      controlsHandler,
      controlBody('iso-2022', operation)
    );
    expect(res._getStatusCode()).toBe(403);
    for (const mutate of [
      addControlsToIssue,
      changeControlInIssue,
      removeControlsFromIssue,
    ])
      expect(mutate).not.toHaveBeenCalled();
  }
);
it.each(subscriptions.PREMIUM.avaliableISO)(
  'permits %s under verified Premium independently of billing',
  async (framework) => {
    entitlement.mockResolvedValue(paid('PREMIUM'));
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue({
      ...member(),
      team: {
        ...member().team,
        subscription: { plan: 'COMMUNITY', status: 'PENDING' },
      },
    });
    expect(
      (
        await invoke(statusHandler, {
          framework,
          control: 'control',
          value: 'planned',
        })
      )._getStatusCode()
    ).toBe(200);
  }
);
it.each(['nistcsfv2', 'soc2v2', 'pcidss_v401'] as const)(
  'requires Ultimate for %s',
  async (framework) => {
    entitlement.mockResolvedValue(paid('PREMIUM'));
    expect(
      (await invoke(controlsHandler, controlBody(framework)))._getStatusCode()
    ).toBe(403);
    entitlement.mockResolvedValue(paid('ULTIMATE'));
    expect(
      (await invoke(controlsHandler, controlBody(framework)))._getStatusCode()
    ).toBe(200);
  }
);
it.each([
  'revoked',
  'expired',
  'invalid',
  'clock-error',
  'unverified',
] as const)('keeps paid frameworks read-only after %s', async (status) => {
  entitlement.mockResolvedValue(
    resolveEntitlement({ teamId: mockTeamMember.teamId, license: { status } })
  );
  expect(
    (await invoke(controlsHandler, controlBody('iso-2022')))._getStatusCode()
  ).toBe(403);
  expect(
    (await invoke(readHandler, {}, 'GET', { iso: 'iso-2022' }))._getBody().data
      .statuses
  ).toEqual({ control: 'well-defined' });
});
it('observes revocation between successive writes without changing membership', async () => {
  entitlement.mockResolvedValueOnce(paid('PREMIUM'));
  expect(
    (await invoke(controlsHandler, controlBody('iso-2022')))._getStatusCode()
  ).toBe(200);
  expect(
    (await invoke(controlsHandler, controlBody('iso-2022')))._getStatusCode()
  ).toBe(403);
  expect(addControlsToIssue).toHaveBeenCalledTimes(1);
});
it.each(['MEMBER', 'AUDITOR'] as const)(
  'does not give %s extra permissions through a license',
  async (role) => {
    entitlement.mockResolvedValue(paid('ULTIMATE'));
    (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(member(role));
    if (role === 'AUDITOR') {
      await expect(
        invoke(controlsHandler, controlBody('mvsp'))
      ).rejects.toThrow('permission-denied');
      expect(entitlement).not.toHaveBeenCalled();
    } else
      expect(
        (await invoke(controlsHandler, controlBody('mvsp')))._getStatusCode()
      ).toBe(200);
    entitlement.mockClear();
    await expect(invoke(selectionHandler, { iso: ['mvsp'] })).rejects.toThrow(
      'permission-denied'
    );
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it('rejects nonmembership before license I/O or mutations', async () => {
  (throwIfNoTeamAccess as jest.Mock).mockRejectedValue(
    new Error('No team access')
  );
  await expect(
    invoke(controlsHandler, controlBody('iso-2022'))
  ).rejects.toThrow('No team access');
  expect(entitlement).not.toHaveBeenCalled();
  expect(addControlsToIssue).not.toHaveBeenCalled();
});
it('uses the authenticated team rather than a second request-supplied identity', async () => {
  await invoke(controlsHandler, {
    ...controlBody('mvsp'),
    teamId: 'other-team',
    slug: 'other-team',
    tier: 'ULTIMATE',
  });
  expect(entitlement).toHaveBeenCalledWith('team-1');
  expect(addControlsToIssue).toHaveBeenCalledWith(
    expect.objectContaining({ slug: 'test-team' })
  );
});
it('preserves paid selections during reduction without deleting their data', async () => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(
    member('OWNER', ['mvsp', 'iso-2022', 'soc2v2'])
  );
  expect(
    (
      await invoke(selectionHandler, { iso: ['iso-2022', 'soc2v2'] })
    )._getStatusCode()
  ).toBe(200);
  expect(setCscIso).toHaveBeenCalledWith({
    slug: 'test-team',
    iso: ['iso-2022', 'soc2v2'],
  });
  expect(setCscStatus).not.toHaveBeenCalled();
});
it('rejects new paid selection but preserves unchanged retained selection', async () => {
  expect(
    (await invoke(selectionHandler, { iso: ['iso-2022'] }))._getStatusCode()
  ).toBe(403);
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(
    member('OWNER', ['iso-2022'])
  );
  expect(
    (await invoke(selectionHandler, { iso: ['iso-2022'] }))._getStatusCode()
  ).toBe(200);
});
it('uses the existing numeric cap from verified state and rejects duplicates', async () => {
  expect(
    (await invoke(selectionHandler, { iso: ['mvsp', 'gdpr'] }))._getBody().error
      .code
  ).toBe('FRAMEWORK_LIMIT');
  entitlement.mockResolvedValue(paid('PREMIUM'));
  expect(
    (
      await invoke(selectionHandler, { iso: ['mvsp', 'gdpr', 'iso-2022'] })
    )._getStatusCode()
  ).toBe(200);
  expect(
    (
      await invoke(selectionHandler, {
        iso: ['mvsp', 'gdpr', 'iso-2022', 'cisv81'],
      })
    )._getStatusCode()
  ).toBe(403);
  entitlement.mockClear();
  expect(
    (await invoke(selectionHandler, { iso: ['mvsp', 'mvsp'] }))._getStatusCode()
  ).toBe(400);
  expect(entitlement).not.toHaveBeenCalled();
});
it('serves historical selection and status without a license lookup', async () => {
  expect((await invoke(selectionHandler, {}, 'GET'))._getStatusCode()).toBe(
    200
  );
  expect(
    (await invoke(readHandler, {}, 'GET', { iso: 'soc2v2' }))._getStatusCode()
  ).toBe(200);
  expect(entitlement).not.toHaveBeenCalled();
});
it('applies the same framework guard to existing Bearer/MCP callers', async () => {
  const res = createMockRes();
  await controlsHandler(
    createMockReq({
      method: 'PUT',
      headers: { authorization: 'Bearer TEST_ONLY_KEY' },
      query: { slug: 'test-team', taskNumber: '5' },
      body: controlBody('iso-2022'),
    }),
    res
  );
  expect(res._getStatusCode()).toBe(403);
  expect(addControlsToIssue).not.toHaveBeenCalled();
});

it('returns safe, team-bound, uncached metadata to a real session member', async () => {
  entitlement.mockResolvedValue(paid('PREMIUM'));
  const res = await invoke(metadataHandler, {}, 'GET');
  expect(res._getHeaders()).toMatchObject({
    'Cache-Control': 'private, no-store',
    Vary: 'Cookie',
  });
  expect(res._getBody().data).toEqual({
    teamId: 'team-1',
    tier: 'PREMIUM',
    status: 'verified',
    availableFrameworks: subscriptions.PREMIUM.avaliableISO,
    expiresAt: expect.any(String),
    graceUntil: null,
  });
  expect(prisma.teamMember.findFirst).toHaveBeenCalledWith({
    where: { userId: 'user-1', team: { slug: 'test-team' } },
    select: { teamId: true, role: true },
  });
});
it.each([null, { role: 'UNKNOWN', teamId: 'team-1' }])(
  'rejects unauthorized metadata before entitlement',
  async (membership) => {
    (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue(membership);
    expect((await invoke(metadataHandler, {}, 'GET'))._getStatusCode()).toBe(
      403
    );
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it('requires a session and a valid slug, and supports GET only', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect((await invoke(metadataHandler, {}, 'GET'))._getStatusCode()).toBe(401);
  expect(prisma.teamMember.findFirst).not.toHaveBeenCalled();
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
  expect(
    (await invoke(metadataHandler, {}, 'GET', { slug: '' }))._getStatusCode()
  ).toBe(400);
  expect((await invoke(metadataHandler, {}, 'POST'))._getStatusCode()).toBe(
    405
  );
  expect(entitlement).not.toHaveBeenCalled();
});
it('does not expose a storage error through metadata', async () => {
  (prisma.teamMember.findFirst as jest.Mock).mockRejectedValue(
    new Error('TEST_ONLY_PRIVATE_STORAGE_DETAIL')
  );
  const res = await invoke(metadataHandler, {}, 'GET');
  expect(res._getStatusCode()).toBe(503);
  expect(res._getBody()).toEqual({
    error: { message: 'csc-access-unavailable' },
  });
});
