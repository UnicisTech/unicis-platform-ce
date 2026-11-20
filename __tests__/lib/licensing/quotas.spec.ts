/** @jest-environment node */
import {
  assertTeamQuotaIncrease,
  enforceTeamQuota,
  requireMembershipInput,
  runTeamQuotaMutation,
  TeamQuotaError,
  type TeamUsage,
} from '@/lib/licensing/quotas';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { prisma } from '@/lib/prisma';
import type { Prisma, Role } from '@/generated/client';
jest.mock('../../../lib/prisma', () => ({
  prisma: { $transaction: jest.fn() },
}));
jest.mock('../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
const usage = (values: Partial<TeamUsage> = {}): TeamUsage => ({
  members: 9,
  admins: 1,
  reservedMembers: 0,
  reservedAdmins: 0,
  ...values,
});
const limits = { maxUsers: 10, maxAdmins: 1 };
beforeEach(() => jest.clearAllMocks());

it('allows the boundary and rejects the next actual member', () => {
  expect(() =>
    assertTeamQuotaIncrease(usage(), usage({ members: 10 }), limits)
  ).not.toThrow();
  expect(() =>
    assertTeamQuotaIncrease(
      usage({ members: 10 }),
      usage({ members: 11 }),
      limits
    )
  ).toThrow(TeamQuotaError);
});
it('counts active invitation reservations against the same user cap', () => {
  expect(() =>
    assertTeamQuotaIncrease(
      usage({ reservedMembers: 1 }),
      usage({ reservedMembers: 2 }),
      limits
    )
  ).toThrow(TeamQuotaError);
});
it('converts a reservation into a member without double-counting', () => {
  expect(() =>
    assertTeamQuotaIncrease(
      usage({ reservedMembers: 1 }),
      usage({ members: 10 }),
      limits
    )
  ).not.toThrow();
});
it('rechecks actual membership growth after downgrade even when reservation occupancy stays unchanged', () => {
  expect(() =>
    assertTeamQuotaIncrease(
      usage({ members: 15, reservedMembers: 1 }),
      usage({ members: 16 }),
      limits
    )
  ).toThrow(TeamQuotaError);
});
it('allows no-op and reductions when already above both caps', () => {
  const before = usage({
    members: 30,
    admins: 5,
    reservedMembers: 2,
    reservedAdmins: 2,
  });
  expect(() => assertTeamQuotaIncrease(before, before, limits)).not.toThrow();
  expect(() =>
    assertTeamQuotaIncrease(
      before,
      { ...before, members: 29, admins: 4 },
      limits
    )
  ).not.toThrow();
});
it('checks administrator growth independently of the user quota', () => {
  expect(() =>
    assertTeamQuotaIncrease(usage(), usage({ admins: 2 }), limits)
  ).toThrow(expect.objectContaining({ quota: 'maxAdmins', limit: 1 }));
});
it('counts privileged reservations without blocking ordinary user growth when only the admin cap is exceeded', () => {
  const before = usage({ admins: 2, reservedAdmins: 1 });
  expect(() =>
    assertTeamQuotaIncrease(before, { ...before, members: 10 }, limits)
  ).not.toThrow();
  expect(() =>
    assertTeamQuotaIncrease(before, { ...before, reservedAdmins: 2 }, limits)
  ).toThrow(TeamQuotaError);
});
it('allows a reserved privileged promotion within the actual admin cap', () => {
  const before = usage({ admins: 0, reservedAdmins: 1 });
  expect(() =>
    assertTeamQuotaIncrease(
      before,
      { ...before, admins: 1, reservedAdmins: 0 },
      limits
    )
  ).not.toThrow();
});
it('does not let a reserved promotion bypass a lowered actual admin cap', () => {
  const before = usage({ admins: 1, reservedAdmins: 1 });
  expect(() =>
    assertTeamQuotaIncrease(
      before,
      { ...before, admins: 2, reservedAdmins: 0 },
      limits
    )
  ).toThrow(TeamQuotaError);
});
it.each([
  ['', 'user', 'MEMBER'],
  ['team', '', 'MEMBER'],
  ['team', 'user', 'SUPERADMIN'],
  ['team', undefined, 'ADMIN'],
])('rejects malformed mutation input %j %j %j', (teamId, userId, role) => {
  expect(() =>
    requireMembershipInput(teamId as string, userId as string, role as Role)
  ).toThrow('Invalid team member input.');
});
it('resolves the verified tier through the actual mutation transaction', async () => {
  const tx = { teamLicense: {} } as unknown as Prisma.TransactionClient;
  (getTeamEntitlement as jest.Mock).mockResolvedValue({ quotas: limits });
  await enforceTeamQuota(tx, 'team-a', usage(), usage({ members: 10 }));
  expect(getTeamEntitlement).toHaveBeenCalledWith('team-a', tx);
});
it('returns a retryable conflict after the bounded serialization retry budget', async () => {
  (prisma.$transaction as jest.Mock).mockRejectedValue({ code: 'P2034' });
  await expect(runTeamQuotaMutation(async () => true)).rejects.toMatchObject({
    status: 409,
    message: 'Team usage changed concurrently. Please retry.',
  });
  expect(prisma.$transaction).toHaveBeenCalledTimes(3);
});
