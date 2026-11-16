/** @jest-environment node */
import { prisma } from '@/lib/prisma';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import {
  requireAssetAccess,
  requireAssetPermission,
  getAssetAccess,
  AssetAccessError,
} from '@/lib/fleet/access';

jest.mock('../../lib/prisma', () => ({
  prisma: { teamMember: { findUnique: jest.fn() } },
}));
jest.mock('../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
const now = Date.UTC(2026, 10, 13, 12);
const paid = (
  tier: 'PREMIUM' | 'ULTIMATE' = 'ULTIMATE',
  status: 'verified' | 'expired' | 'revoked' = 'verified'
) =>
  resolveEntitlement({
    teamId: 'team-a',
    hostingType: 'saas',
    nowMs: now,
    onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
    license: {
      status,
      snapshot: {
        teamId: 'team-a',
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: now,
        expiresAtMs: now + 86400000,
      },
    },
  });

beforeEach(() => {
  jest.clearAllMocks();
  (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue({
    role: 'ADMIN',
  });
  (getTeamEntitlement as jest.Mock).mockResolvedValue(paid());
});
it.each(['ADMIN', 'OWNER'])(
  'allows licensed %s provisioning after current membership verification',
  async (role) => {
    (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue({ role });
    await expect(
      requireAssetAccess(
        'user-a',
        'team-a',
        'team_fleet_connect',
        'create',
        'write'
      )
    ).resolves.toMatchObject({ role });
    expect(prisma.teamMember.findUnique).toHaveBeenCalledWith({
      where: { teamId_userId: { teamId: 'team-a', userId: 'user-a' } },
      select: { role: true },
    });
  }
);
it.each([
  resolveEntitlement({ teamId: 'team-a' }),
  paid('PREMIUM'),
  paid('ULTIMATE', 'expired'),
  paid('ULTIMATE', 'revoked'),
])('rejects paid operations for tier/status %j', async (entitlement) => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(entitlement);
  await expect(
    requireAssetAccess(
      'user-a',
      'team-a',
      'team_fleet_connect',
      'create',
      'write'
    )
  ).rejects.toMatchObject({ status: 403, code: 'LICENSE_REQUIRED' });
});
it.each([null, { role: 'MEMBER' }, { role: 'AUDITOR' }, { role: 'unknown' }])(
  'checks role/membership before license: %j',
  async (membership) => {
    (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue(membership);
    await expect(
      requireAssetAccess(
        'user-a',
        'other-team',
        'team_fleet_connect',
        'create',
        'write'
      )
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(getTeamEntitlement).not.toHaveBeenCalled();
  }
);
it.each(['MEMBER', 'AUDITOR'])(
  'allows a paid %s enrollment capability only with a current readable membership',
  async (role) => {
    (prisma.teamMember.findUnique as jest.Mock).mockResolvedValue({ role });
    await expect(requireAssetAccess('user-a', 'team-a')).resolves.toMatchObject(
      { role }
    );
  }
);
it('preserves authorized reads/basic export without touching the license provider', async () => {
  for (const operation of ['read', 'basicExport'] as const)
    await expect(
      requireAssetAccess(
        'user-a',
        'team-a',
        'asset_dashboard',
        'read',
        operation
      )
    ).resolves.toMatchObject({ role: 'ADMIN' });
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});
it('preserves explicit credential revocation independently of paid access', async () => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(
    paid('ULTIMATE', 'revoked')
  );
  await expect(
    requireAssetPermission('user-a', 'team-a', 'team_fleet_connect', 'delete')
  ).resolves.toMatchObject({ role: 'ADMIN' });
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});
it('returns safe read-only state instead of hiding data after license loss', async () => {
  (getTeamEntitlement as jest.Mock).mockResolvedValue(
    paid('ULTIMATE', 'revoked')
  );
  await expect(getAssetAccess('team-a', 'ADMIN')).resolves.toMatchObject({
    tier: 'COMMUNITY',
    status: 'revoked',
    canRead: true,
    canReadSettings: true,
    licensed: false,
    canWrite: false,
  });
});
it('does not grant member mutations with an Ultimate license', async () => {
  await expect(getAssetAccess('team-a', 'MEMBER')).resolves.toMatchObject({
    licensed: true,
    canRead: true,
    canReadSettings: false,
    canWrite: false,
  });
});
it('rejects malformed team IDs before any database/provider query', async () => {
  await expect(requireAssetAccess('user-a', '')).rejects.toBeInstanceOf(
    AssetAccessError
  );
  expect(prisma.teamMember.findUnique).not.toHaveBeenCalled();
  expect(getTeamEntitlement).not.toHaveBeenCalled();
});
