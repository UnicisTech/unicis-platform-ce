import { prisma } from '@/lib/prisma';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { FEATURE_TIER } from '@/lib/licensing/features';
import { hasRequiredPlan } from '@/lib/subscriptions';
import type { AuditAccess } from '@/types/audit-access';

export const getAuditMembership = (userId: string, slug: string) =>
  prisma.teamMember.findFirst({
    where: { userId, team: { slug } },
    select: { teamId: true, role: true },
  });

/** Eligibility for server-generated records, not permission to submit events. */
export const getAuditAccess = async (teamId: string): Promise<AuditAccess> => {
  const entitlement = await getTeamEntitlement(teamId);
  return {
    teamId,
    tier: entitlement.tier,
    status: entitlement.status,
    canRecord: hasRequiredPlan(entitlement.tier, FEATURE_TIER.auditLog),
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
