import type { Prisma } from '@/generated/client';
import { Role } from '@/generated/browser';
import { ApiError } from '@/lib/errors';
import { getTeamEntitlement } from './access';
import type { PlanQuotas } from './policy';
import {
  runSerializableTransaction,
  isRetryableTransactionError,
} from '@/lib/prisma-transaction';

export type TeamUsage = {
  members: number;
  admins: number;
  reservedMembers: number;
  reservedAdmins: number;
};

export class TeamQuotaError extends ApiError {
  readonly code = 'TEAM_QUOTA_EXCEEDED';
  constructor(
    readonly quota: 'maxUsers' | 'maxAdmins',
    readonly limit: number
  ) {
    super(
      403,
      quota === 'maxUsers'
        ? 'You have reached the maximum number of members or reserved invitations per team.'
        : 'You have reached the maximum number of administrators or reserved admin invitations per team.'
    );
  }
}

export const isAdministrator = (role?: Role) =>
  role === Role.ADMIN || role === Role.OWNER;
export const normalizeInvitationEmail = (email: string) =>
  email.trim().toLowerCase();
export const requireMembershipInput = (
  teamId: string,
  userId: string,
  role: Role
) => {
  if (
    ![teamId, userId].every(
      (value) =>
        typeof value === 'string' && value.length > 0 && value.length <= 256
    ) ||
    !Object.values(Role).includes(role)
  )
    throw new ApiError(400, 'Invalid team member input.');
};

/** Actual members count even above a downgraded cap. Reservations are distinct
 * unexpired emails; a provisioned member consumes its reservation, while an
 * outstanding privileged invitation can still reserve a later role upgrade.
 * Aggregate in PostgreSQL instead of loading all team members into the process.
 */
export const getTeamUsage = async (
  tx: Prisma.TransactionClient,
  teamId: string,
  now: Date
): Promise<TeamUsage> => {
  const [usage] = await tx.$queryRaw<TeamUsage[]>`
    WITH memberships AS (
      SELECT m.role, lower(u.email) AS email
      FROM "TeamMember" m JOIN "User" u ON u.id = m."userId"
      WHERE m."teamId" = ${teamId}
    ), reservations AS (
      SELECT lower(i.email) AS email, bool_or(i.role IN ('ADMIN', 'OWNER')) AS privileged
      FROM "Invitation" i
      WHERE i."teamId" = ${teamId} AND i.expires > ${now}
      GROUP BY lower(i.email)
    )
    SELECT
      (SELECT count(*)::int FROM memberships) AS members,
      (SELECT count(*)::int FROM memberships WHERE role IN ('ADMIN', 'OWNER')) AS admins,
      (SELECT count(*)::int FROM reservations r WHERE NOT EXISTS (
        SELECT 1 FROM memberships m WHERE m.email = r.email
      )) AS "reservedMembers",
      (SELECT count(*)::int FROM reservations r WHERE r.privileged AND NOT EXISTS (
        SELECT 1 FROM memberships m WHERE m.email = r.email AND m.role IN ('ADMIN', 'OWNER')
      )) AS "reservedAdmins"`;
  return usage;
};

export const assertTeamQuotaIncrease = (
  before: TeamUsage,
  after: TeamUsage,
  limits: Pick<PlanQuotas, 'maxUsers' | 'maxAdmins'>
) => {
  for (const [actual, reserved, quota] of [
    ['members', 'reservedMembers', 'maxUsers'],
    ['admins', 'reservedAdmins', 'maxAdmins'],
  ] as const) {
    const actualGrowth =
      after[actual] > before[actual] && after[actual] > limits[quota];
    const occupiedGrowth =
      after[actual] + after[reserved] > before[actual] + before[reserved] &&
      after[actual] + after[reserved] > limits[quota];
    if (actualGrowth || occupiedGrowth)
      throw new TeamQuotaError(quota, limits[quota]);
  }
};

/** Entitlement reads and writes share the same serializable snapshot. */
export const enforceTeamQuota = async (
  tx: Prisma.TransactionClient,
  teamId: string,
  before: TeamUsage,
  after: TeamUsage
) => {
  const entitlement = await getTeamEntitlement(teamId, tx);
  assertTeamQuotaIncrease(before, after, entitlement.quotas);
};

export const runTeamQuotaMutation = async <Result>(
  operation: (tx: Prisma.TransactionClient) => Promise<Result>
): Promise<Result> => {
  try {
    return await runSerializableTransaction(operation);
  } catch (error) {
    if (isRetryableTransactionError(error))
      throw new ApiError(409, 'Team usage changed concurrently. Please retry.');
    throw error;
  }
};
