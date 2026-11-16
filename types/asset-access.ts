import type { EntitlementStatus } from '@/lib/licensing/policy';

/** Safe UI state, never a capability to call Fleet or grant server access. */
export type AssetAccess = {
  teamId: string;
  tier: 'COMMUNITY' | 'PREMIUM' | 'ULTIMATE';
  status: EntitlementStatus;
  canRead: boolean;
  canReadSettings: boolean;
  licensed: boolean;
  canWrite: boolean;
  expiresAt: string | null;
  graceUntil: string | null;
};
