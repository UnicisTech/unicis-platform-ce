import type { Prisma } from '@/generated/client';
import { Role } from '@/generated/browser';
import { ApiError } from '@/lib/errors';
import {
  enforceTeamQuota,
  getTeamUsage,
  isAdministrator,
  requireMembershipInput,
  runTeamQuotaMutation,
} from '@/lib/licensing/quotas';

/** Internal mutation; callers authenticate their session, SSO or SCIM context.
 * Invitation acceptance reuses this inside its token-consumption transaction.
 */
export const upsertTeamMemberInTransaction = async (
  tx: Prisma.TransactionClient,
  teamId: string,
  userId: string,
  role: Role,
  options: { updateOnly?: boolean; preserveExistingRole?: boolean } = {}
) => {
  requireMembershipInput(teamId, userId, role);
  const key = { teamId_userId: { teamId, userId } };
  const existing = await tx.teamMember.findUnique({ where: key });
  if (options.updateOnly && !existing)
    throw new ApiError(404, 'Team member not found.');
  if (existing && (existing.role === role || options.preserveExistingRole))
    return existing;

  const adminGrowth =
    Number(isAdministrator(role)) - Number(isAdministrator(existing?.role));
  if (!existing || adminGrowth > 0) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    const now = new Date();
    const before = await getTeamUsage(tx, teamId, now);
    const invitations = await tx.invitation.findMany({
      where: {
        teamId,
        email: { equals: user.email, mode: 'insensitive' },
        expires: { gt: now },
      },
      select: { role: true },
    });
    // Legacy email casing can produce more than one platform identity. Credit
    // only the reservation actually counted by getTeamUsage, never another
    // pending person's slot when one matching identity was already provisioned.
    const emailMembers = invitations.length
      ? await tx.teamMember.findMany({
          where: {
            teamId,
            user: { email: { equals: user.email, mode: 'insensitive' } },
          },
          select: { role: true },
        })
      : [];
    const reservedMember = invitations.length > 0 && emailMembers.length === 0;
    const reservedAdmin =
      invitations.some((invitation) => isAdministrator(invitation.role)) &&
      !emailMembers.some((member) => isAdministrator(member.role));
    const after = {
      members: before.members + Number(!existing),
      admins: before.admins + adminGrowth,
      reservedMembers: before.reservedMembers - Number(reservedMember),
      reservedAdmins:
        before.reservedAdmins - Number(reservedAdmin && adminGrowth > 0),
    };
    await enforceTeamQuota(tx, teamId, before, after);
  }

  return tx.teamMember.upsert({
    where: key,
    create: { teamId, userId, role },
    update: { role },
  });
};

export const addTeamMemberWithQuota = (
  teamId: string,
  userId: string,
  role: Role
) =>
  runTeamQuotaMutation((tx) =>
    upsertTeamMemberInTransaction(tx, teamId, userId, role)
  );

export const updateTeamMemberRole = (
  teamId: string,
  userId: string,
  role: Role
) =>
  runTeamQuotaMutation((tx) =>
    upsertTeamMemberInTransaction(tx, teamId, userId, role, {
      updateOnly: true,
    })
  );

/** Existing SSO users retain their current role and base sign-in after loss. */
export const ensureTeamMember = (teamId: string, userId: string, role: Role) =>
  runTeamQuotaMutation((tx) =>
    upsertTeamMemberInTransaction(tx, teamId, userId, role, {
      preserveExistingRole: true,
    })
  );
