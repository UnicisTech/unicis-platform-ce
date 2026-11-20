import { ApiError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { Invitation, Role } from '@/generated/client';
import { v4 as uuidv4 } from 'uuid';
import {
  enforceTeamQuota,
  getTeamUsage,
  isAdministrator,
  normalizeInvitationEmail,
  requireMembershipInput,
  runTeamQuotaMutation,
} from '@/lib/licensing/quotas';
import { upsertTeamMemberInTransaction } from 'models/membership';
import { email as emailSchema } from '@/lib/zod/primitives';

export const getInvitations = async (teamId: string) => {
  return await prisma.invitation.findMany({
    where: {
      teamId,
    },
  });
};

export const countInvitations = (teamId: string) =>
  prisma.invitation.count({ where: { teamId } });

export const getInvitation = async (
  key: { token: string } | { id: string }
) => {
  const invitation = await prisma.invitation.findUnique({
    where: key,
    include: {
      team: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!invitation) {
    throw new ApiError(404, 'Invitation not found.');
  }

  return invitation;
};

export const createInvitation = async (param: {
  teamId: string;
  invitedBy: string;
  email: string;
  role: Role;
}) => {
  const { teamId, invitedBy, role } = param;
  requireMembershipInput(teamId, invitedBy, role);
  const parsedEmail = emailSchema.safeParse(
    typeof param.email === 'string' ? param.email.trim() : param.email
  );
  if (!parsedEmail.success)
    throw new ApiError(400, 'Invalid invitation email.');
  const email = normalizeInvitationEmail(parsedEmail.data);
  return runTeamQuotaMutation(async (tx) => {
    const now = new Date();
    const prior = await tx.invitation.findMany({
      where: { teamId, email: { equals: email, mode: 'insensitive' } },
      select: { id: true, expires: true },
    });
    if (prior.some((invitation) => invitation.expires > now))
      throw new ApiError(400, 'An invitation already exists for this email.');
    const existingMember = await tx.teamMember.findFirst({
      where: {
        teamId,
        user: { email: { equals: email, mode: 'insensitive' } },
      },
      select: { id: true },
    });
    if (existingMember)
      throw new ApiError(400, 'This user already in your team.');

    const before = await getTeamUsage(tx, teamId, now);
    await enforceTeamQuota(tx, teamId, before, {
      ...before,
      reservedMembers: before.reservedMembers + 1,
      reservedAdmins: before.reservedAdmins + Number(isAdministrator(role)),
    });
    // Reissuing an expired invitation replaces its token without making its
    // expired reservation consume a second slot. Failed checks roll this back.
    if (prior.length)
      await tx.invitation.deleteMany({
        where: { id: { in: prior.map((invitation) => invitation.id) }, teamId },
      });
    return tx.invitation.create({
      data: {
        token: uuidv4(),
        expires: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        teamId,
        invitedBy,
        email,
        role,
      },
    });
  });
};

/** Validate the current identity and consume the token in the same transaction
 * that replaces the reservation with membership. The URL team cannot be swapped.
 */
export const acceptTeamInvitation = async (param: {
  token: string;
  userId: string;
  teamSlug: string;
}) => {
  if (
    ![param.token, param.userId, param.teamSlug].every(
      (value) =>
        typeof value === 'string' && value.length > 0 && value.length <= 256
    )
  )
    throw new ApiError(400, 'Invalid invitation request.');
  return runTeamQuotaMutation(async (tx) => {
    const invitation = await tx.invitation.findUnique({
      where: { token: param.token },
      include: { team: { select: { slug: true } } },
    });
    if (!invitation || invitation.team.slug !== param.teamSlug)
      throw new ApiError(404, 'Invitation not found.');
    if (invitation.expires.getTime() <= Date.now())
      throw new ApiError(400, 'Invitation expired. Please request a new one.');
    const user = await tx.user.findUniqueOrThrow({
      where: { id: param.userId },
      select: { email: true },
    });
    if (
      normalizeInvitationEmail(user.email) !==
      normalizeInvitationEmail(invitation.email)
    )
      throw new ApiError(
        400,
        'You must be logged in with the email address you were invited with.'
      );
    const member = await upsertTeamMemberInTransaction(
      tx,
      invitation.teamId,
      param.userId,
      invitation.role
    );
    await tx.invitation.delete({ where: { id: invitation.id } });
    return { teamId: invitation.teamId, member };
  });
};

export const deleteInvitation = async (
  key: { token: string } | { id: string }
) => {
  return await prisma.invitation.delete({
    where: key,
  });
};

export const isInvitationExpired = async (invitation: Invitation) => {
  return invitation.expires.getTime() <= Date.now();
};
