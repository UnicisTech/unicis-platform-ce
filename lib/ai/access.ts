import { prisma } from '@/lib/prisma';
import { isAllowed, type RoleType } from '@/lib/permissions';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { evaluateAccess } from '@/lib/licensing/policy';
import type { AiAccess } from '@/types/ai-access';

/** AI already permits all current team roles; do not grant via bearer roles. */
export const getAiMembership = async (userId: string, slug: string) => {
  const member = await prisma.teamMember.findFirst({
    where: { userId, team: { slug } },
    select: { teamId: true, role: true },
  });
  return member && isAllowed(member.role, 'team', 'read') ? member : null;
};

/** Local verified state only. Billing rows and caller-supplied tiers are ignored. */
export const getAiAccess = async (
  teamId: string,
  role: RoleType
): Promise<AiAccess> => {
  const entitlement = await getTeamEntitlement(teamId);
  const decision = evaluateAccess({
    entitlement,
    membership: { teamId, role },
    resource: 'team',
    action: 'read',
    operation: 'execute',
    target: { kind: 'feature', name: 'aiChat' },
  });
  return {
    teamId,
    tier: entitlement.tier,
    status: entitlement.status,
    canExecute: decision.allowed,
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
