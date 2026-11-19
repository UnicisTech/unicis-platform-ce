import type { EntitlementStatus } from '@/lib/licensing/policy';
import type { SubscriptionType } from '@/lib/subscriptions';
import type { ApiKey } from 'types';

/** Public metadata only; grants no server capability. */
export type ApiKeyAccess = {
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  canRead: boolean;
  canCreate: boolean;
  canRevoke: boolean;
  expiresAt: string | null;
  graceUntil: string | null;
};

export type ApiKeyListResponse = { data: ApiKey[]; access: ApiKeyAccess };
