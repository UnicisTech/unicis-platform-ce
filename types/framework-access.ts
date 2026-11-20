import type { EntitlementStatus } from '@/lib/licensing/policy';
import type { SubscriptionType } from '@/lib/subscriptions';
import type { ISO } from 'types/csc';

export type FrameworkAccess = {
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  availableFrameworks: ISO[];
  expiresAt: string | null;
  graceUntil: string | null;
};
