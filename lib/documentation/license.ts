import { getTeamEntitlement } from '@/lib/licensing/access';
import { hasFeatureTier } from '@/lib/licensing/features';
import { isAllowed, type RoleType } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';
import { documentVisibilityWhere } from './access';

export const hasPolicyHubLicense = async (teamId: string) =>
  hasFeatureTier((await getTeamEntitlement(teamId)).tier, 'policyHub');

/** Show the module to Community members only when they have visible history. */
export const canReadPolicyHub = async (
  member: { teamId: string; userId: string; role: RoleType },
  licensed = false
) =>
  isAllowed(member.role, 'documentation', 'read') &&
  (licensed ||
    Boolean(
      await prisma.documentation.findFirst({
        where: documentVisibilityWhere(member),
        select: { id: true },
      })
    ));
