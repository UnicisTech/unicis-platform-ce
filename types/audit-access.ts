import type { EntitlementStatus } from '@/lib/licensing/policy';
import type { SubscriptionType } from '@/lib/subscriptions';

/** Safe display state; provider configuration/delivery health is separate. */
export type AuditAccess = {
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  canRecord: boolean;
  expiresAt: string | null;
  graceUntil: string | null;
};
