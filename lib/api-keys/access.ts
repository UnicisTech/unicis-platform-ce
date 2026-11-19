import { prisma } from '@/lib/prisma';
import { isAllowed, type RoleType } from '@/lib/permissions';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { evaluateAccess } from '@/lib/licensing/policy';
import { FEATURE_TIER } from '@/lib/licensing/features';
import type { ApiKeyAccess } from '@/types/api-key-access';

export const getApiKeyMembership = (userId: string, slug: string) =>
  prisma.teamMember.findFirst({
    where: { userId, team: { slug } },
    select: { teamId: true, role: true },
  });

export type ApiKeyMembership = { teamId: string; role: RoleType };

export const getApiKeyAccess = async (
  member: ApiKeyMembership
): Promise<ApiKeyAccess> => {
  const entitlement = await getTeamEntitlement(member.teamId);
  return {
    teamId: member.teamId,
    tier: entitlement.tier,
    status: entitlement.status,
    canRead: isAllowed(member.role, 'team_api_key', 'read'),
    canRevoke: isAllowed(member.role, 'team_api_key', 'delete'),
    canCreate: evaluateAccess({
      entitlement,
      membership: member,
      resource: 'team_api_key',
      action: 'create',
      operation: 'write',
      target: { kind: 'feature', name: 'apiKeyManagement' },
    }).allowed,
    expiresAt:
      entitlement.expiresAtMs === undefined
        ? null
        : new Date(entitlement.expiresAtMs).toISOString(),
    graceUntil:
      entitlement.graceUntilMs === undefined
        ? null
        : new Date(entitlement.graceUntilMs).toISOString(),
  };
};

export class ApiKeyLicenseError extends Error {
  readonly status = 403;
  readonly code = 'LICENSE_REQUIRED';
  readonly requiredTier = FEATURE_TIER.apiKeyManagement;
  constructor() {
    super('api-key-license-required');
  }
}

/** Call only after current team/resource authorization, before generating a key. */
export const requireApiKeyCreation = async (member: ApiKeyMembership) => {
  if (!(await getApiKeyAccess(member)).canCreate)
    throw new ApiKeyLicenseError();
};
