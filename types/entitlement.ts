import type { EntitlementStatus } from '@/lib/licensing/policy';
import type { SubscriptionType } from '@/lib/subscriptions';
import type { TeamWithMemberCountDto } from 'types/dto';

/** Public display state, independent of billing and ADMIN-only key management. */
export type TeamEntitlementView = {
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  expiresAt: string | null;
  graceUntil: string | null;
};

export type TeamListItem = TeamWithMemberCountDto & {
  entitlement: TeamEntitlementView;
};
