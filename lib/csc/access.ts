import { getTeamEntitlement } from '@/lib/licensing/access';
import { getRequiredTier } from '@/lib/licensing/features';
import { isAllowed, type RoleType } from '@/lib/permissions';
import { hasRequiredPlan, subscriptions } from '@/lib/subscriptions';
import type { SubscriptionType } from '@/lib/subscriptions';
import type { FrameworkAccess } from '@/types/framework-access';
import type { ISO } from 'types/csc';

type Membership = { teamId: string; role: RoleType };

export class FrameworkAccessError extends Error {
  readonly status = 403;
  constructor(
    readonly code: 'LICENSE_REQUIRED' | 'FORBIDDEN' | 'FRAMEWORK_LIMIT',
    message: string,
    readonly framework?: ISO,
    readonly requiredTier?: SubscriptionType
  ) {
    super(message);
  }
}

export const getFrameworkAccess = async (
  teamId: string
): Promise<FrameworkAccess> => {
  const entitlement = await getTeamEntitlement(teamId);
  return {
    teamId,
    tier: entitlement.tier,
    status: entitlement.status,
    availableFrameworks: [...subscriptions[entitlement.tier].avaliableISO],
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

/** Existing route authorization must precede licensing. Also check it here so
 * direct server callers cannot resolve eligibility for an unauthorized actor.
 */
const authorize = (member: Membership, resource: 'task' | 'team') => {
  if (!member.teamId || !isAllowed(member.role, resource, 'update'))
    throw new FrameworkAccessError(
      'FORBIDDEN',
      'Insufficient team permissions'
    );
};

const assertWritable = (tier: SubscriptionType, frameworks: ISO[]) => {
  for (const framework of frameworks) {
    const requiredTier = getRequiredTier({
      kind: 'framework',
      name: framework,
    });
    if (!requiredTier || !hasRequiredPlan(tier, requiredTier))
      throw new FrameworkAccessError(
        'LICENSE_REQUIRED',
        'csc-license-required',
        framework,
        requiredTier ?? undefined
      );
  }
};

/** Includes removals/changes to paid control data: it becomes read-only on loss. */
export const requireFrameworkWrite = async (
  member: Membership,
  framework: ISO
) => {
  authorize(member, 'task');
  const entitlement = await getTeamEntitlement(member.teamId);
  assertWritable(entitlement.tier, [framework]);
};

/** Existing selections survive downgrade. Only newly enabled frameworks need
 * entitlement. Selection reduction does not delete their stored control data.
 */
export const requireFrameworkSelection = async (
  member: Membership,
  current: ISO[],
  next: ISO[]
) => {
  authorize(member, 'team');
  const entitlement = await getTeamEntitlement(member.teamId);
  assertWritable(
    entitlement.tier,
    next.filter((iso) => !current.includes(iso))
  );
  // Keep the existing cap, now from verified state. Comprehensive transactional
  // quota enforcement across mutation paths remains iteration 9.
  const maxFrameworks = subscriptions[entitlement.tier].maxFrameworks;
  if (next.length > maxFrameworks && next.length > current.length)
    throw new FrameworkAccessError(
      'FRAMEWORK_LIMIT',
      `Your subscription plan allows up to ${maxFrameworks} frameworks to be selected.`
    );
};
