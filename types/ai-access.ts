import type { EntitlementStatus } from '@/lib/licensing/policy';
import type { SubscriptionType } from '@/lib/subscriptions';

/** Display state, never a capability to invoke the model. */
export type AiAccess = {
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  canExecute: boolean;
  expiresAt: string | null;
  graceUntil: string | null;
};
