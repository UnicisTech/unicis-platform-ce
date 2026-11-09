import 'server-only';

// Next.js entry point. The pure policy is also reusable by the Node worker;
// neither module performs I/O or accepts wire tokens as verified state.
export { FEATURE_TIER, getRequiredTier } from './features';
export type { AccessTarget, FeatureId } from './features';
export { evaluateAccess, getQuotaLimit, resolveEntitlement } from './policy';
export type {
  AccessDecision,
  AccessOperation,
  Entitlement,
  EntitlementStatus,
  HostingType,
  LicenseSource,
  LicenseState,
  LicenseStatus,
  LicensingAuthority,
  OnlinePolicy,
  PaidTier,
  PlanQuotas,
  ResolveEntitlementInput,
  VerifiedLicenseSnapshot,
} from './policy';
