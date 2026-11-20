import { getTeamEntitlement } from './access';
import type { TeamEntitlementView } from '@/types/entitlement';

/** Local verified state only; never return a credential, proof or billing row. */
export const getTeamEntitlementView = async (
  teamId: string
): Promise<TeamEntitlementView> => {
  const entitlement = await getTeamEntitlement(teamId);
  return {
    teamId,
    tier: entitlement.tier,
    status: entitlement.status,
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
