import {
  isAllowed,
  type Action,
  type Resource,
  type RoleType,
} from '@/lib/permissions';
import {
  hasRequiredPlan,
  planOrder,
  subscriptions,
  type SubscriptionType,
} from '@/lib/subscriptions';
import { getRequiredTier, type AccessTarget } from './features';

export type HostingType = 'saas' | 'selfhosted';
export type LicenseSource = 'ONLINE' | 'OFFLINE';
export type PaidTier = Exclude<SubscriptionType, 'COMMUNITY'>;
export type LicenseStatus =
  | 'unverified'
  | 'verified'
  | 'invalid'
  | 'revoked'
  | 'expired'
  | 'clock-error';
export type EntitlementStatus = LicenseStatus | 'grace' | 'grace-exhausted';

/** Internal server state from the verifier/store, never a request body.
 * Wire timestamps use seconds; these explicitly named internal fields use ms.
 * This policy does not verify a signature or create a trusted snapshot.
 */
export type VerifiedLicenseSnapshot = Readonly<{
  teamId: string;
  hostingType: HostingType;
  source: LicenseSource;
  tier: PaidTier;
  expiresAtMs: number;
  verifiedAtMs: number;
}>;

export type LicenseState = Readonly<{
  /** Last authoritative result. Transport failure never replaces this status. */
  status: LicenseStatus;
  snapshot?: VerifiedLicenseSnapshot;
  refreshUnavailable?: boolean;
  clockHighWaterAtMs?: number;
}>;

export type OnlinePolicy = Readonly<{
  checkIntervalMs: number;
  /** Outage deadline is measured from the last successful check. */
  gracePeriodMs: number;
}>;

export type ResolveEntitlementInput = {
  teamId: string;
  hostingType?: HostingType;
  license?: LicenseState | null;
  onlinePolicy?: OnlinePolicy;
  nowMs?: number;
  clockRollbackToleranceMs?: number;
};

export type PlanQuotas = Readonly<{
  maxUsers: number;
  maxAdmins: number;
  maxFrameworks: number;
}>;

export type Entitlement = Readonly<{
  teamId: string;
  tier: SubscriptionType;
  status: EntitlementStatus;
  source: LicenseSource | null;
  quotas: PlanQuotas;
  expiresAtMs?: number;
  verifiedAtMs?: number;
  graceUntilMs?: number;
}>;

const isTier = (tier: unknown): tier is SubscriptionType =>
  typeof tier === 'string' &&
  Object.prototype.hasOwnProperty.call(planOrder, tier);

const isTimestamp = (value: number) =>
  Number.isSafeInteger(value) && value >= 0;

/** Tolerated skew never moves effective time backwards or extends expiry. */
export const resolveOfflineClock = (
  nowMs: number,
  highWaterAtMs: number,
  toleranceMs: number
) => ({
  nowMs: Math.max(nowMs, highWaterAtMs),
  valid:
    isTimestamp(nowMs) &&
    isTimestamp(highWaterAtMs) &&
    isTimestamp(toleranceMs) &&
    toleranceMs <= 300000 &&
    nowMs + toleranceMs >= highWaterAtMs,
});

export const resolveEntitlement = (
  input: ResolveEntitlementInput
): Entitlement => {
  const build = (
    tier: SubscriptionType,
    status: EntitlementStatus,
    snapshot?: VerifiedLicenseSnapshot,
    graceUntilMs?: number
  ): Entitlement => {
    const { maxUsers, maxAdmins, maxFrameworks } = subscriptions[tier];
    return Object.freeze({
      teamId: input.teamId,
      tier,
      status,
      source: snapshot?.source ?? null,
      quotas: Object.freeze({ maxUsers, maxAdmins, maxFrameworks }),
      ...(snapshot && {
        expiresAtMs: snapshot.expiresAtMs,
        verifiedAtMs: snapshot.verifiedAtMs,
      }),
      ...(graceUntilMs !== undefined && { graceUntilMs }),
    });
  };

  const state = input.license;
  if (!state || state.status === 'unverified') {
    return build('COMMUNITY', 'unverified');
  }

  if (state.status !== 'verified') {
    const status = state.status;
    return build(
      'COMMUNITY',
      status === 'revoked' || status === 'expired' || status === 'clock-error'
        ? status
        : 'invalid'
    );
  }

  const snapshot = state.snapshot;
  if (
    !snapshot ||
    !input.teamId ||
    snapshot.teamId !== input.teamId ||
    (input.hostingType !== 'saas' && input.hostingType !== 'selfhosted') ||
    snapshot.hostingType !== input.hostingType ||
    (snapshot.source !== 'ONLINE' && snapshot.source !== 'OFFLINE') ||
    (snapshot.source === 'OFFLINE' && input.hostingType !== 'selfhosted') ||
    (snapshot.tier !== 'PREMIUM' && snapshot.tier !== 'ULTIMATE') ||
    !isTimestamp(snapshot.expiresAtMs) ||
    !isTimestamp(snapshot.verifiedAtMs) ||
    snapshot.expiresAtMs <= snapshot.verifiedAtMs
  ) {
    return build('COMMUNITY', 'invalid');
  }

  let nowMs = input.nowMs ?? Date.now();
  if (snapshot.source === 'OFFLINE') {
    const clock = resolveOfflineClock(
      nowMs,
      state.clockHighWaterAtMs ?? Number.NaN,
      input.clockRollbackToleranceMs ?? 60000
    );
    if (!clock.valid) return build('COMMUNITY', 'clock-error');
    nowMs = clock.nowMs;
  }
  if (!isTimestamp(nowMs) || nowMs < snapshot.verifiedAtMs) {
    return build('COMMUNITY', 'clock-error');
  }
  if (nowMs >= snapshot.expiresAtMs) {
    return build('COMMUNITY', 'expired', snapshot);
  }

  if (snapshot.source === 'OFFLINE') {
    return build(snapshot.tier, 'verified', snapshot);
  }

  const policy = input.onlinePolicy;
  if (
    !policy ||
    !isTimestamp(policy.checkIntervalMs) ||
    policy.checkIntervalMs === 0 ||
    !isTimestamp(policy.gracePeriodMs)
  ) {
    return build('COMMUNITY', 'invalid');
  }

  const isStale = nowMs >= snapshot.verifiedAtMs + policy.checkIntervalMs;
  if (state.refreshUnavailable || isStale) {
    const graceUntilMs = Math.min(
      snapshot.expiresAtMs,
      snapshot.verifiedAtMs + policy.gracePeriodMs
    );
    return nowMs < graceUntilMs
      ? build(snapshot.tier, 'grace', snapshot, graceUntilMs)
      : build('COMMUNITY', 'grace-exhausted', snapshot, graceUntilMs);
  }

  return build(snapshot.tier, 'verified', snapshot);
};

export type AccessOperation = 'read' | 'basicExport' | 'write' | 'execute';
export type AccessDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: 'permission-denied' | 'unknown-target' | 'invalid-operation';
    }
  | {
      allowed: false;
      reason: 'license-required';
      requiredTier: SubscriptionType;
    };

/** Call after authentication. Membership and operation intent must be derived
 * server-side. Reading means existing authorized data, not issuing secrets or
 * starting computation. Quota mutations are enforced separately in iteration 9.
 */
export const evaluateAccess = ({
  entitlement,
  membership,
  resource,
  action,
  operation,
  target,
}: {
  entitlement: Entitlement;
  membership: Readonly<{ teamId: string; role: RoleType }> | null;
  resource: Resource;
  action: Action;
  operation: AccessOperation;
  target: AccessTarget;
}): AccessDecision => {
  if (
    !membership ||
    !membership.teamId ||
    membership.teamId !== entitlement.teamId ||
    !isAllowed(membership.role, resource, action)
  ) {
    return { allowed: false, reason: 'permission-denied' };
  }

  const requiredTier = getRequiredTier(target);

  if (!requiredTier || !isTier(requiredTier)) {
    return { allowed: false, reason: 'unknown-target' };
  }

  if (
    !['read', 'basicExport', 'write', 'execute'].includes(operation) ||
    ((operation === 'read' || operation === 'basicExport') &&
      action !== 'read') ||
    (operation === 'write' && action === 'read')
  ) {
    return { allowed: false, reason: 'invalid-operation' };
  }

  if (operation === 'read' || operation === 'basicExport') {
    return { allowed: true };
  }

  return hasRequiredPlan(entitlement.tier, requiredTier)
    ? { allowed: true }
    : { allowed: false, reason: 'license-required', requiredTier };
};

export const getQuotaLimit = (
  entitlement: Entitlement,
  quota: keyof PlanQuotas
): number => {
  if (!Object.prototype.hasOwnProperty.call(entitlement.quotas, quota)) {
    throw new Error('Unknown plan quota');
  }
  return entitlement.quotas[quota];
};
