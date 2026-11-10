import 'server-only';

// Next.js entry point. Node workers can import the implementation modules.
// Persistence is kept in models/license.ts rather than loaded with pure policy.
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
  OnlinePolicy,
  PaidTier,
  PlanQuotas,
  ResolveEntitlementInput,
  VerifiedLicenseSnapshot,
} from './policy';
export { createLicenseVerifier } from './verification';
export type {
  LicenseVerifier,
  VerificationConfig,
  VerifiedGrant,
  VerifiedOnlineResult,
  OnlineVerificationContext,
} from './verification';
export { createLicenseCipher, readLicenseEncryptionConfig } from './encryption';
export type { LicenseCipher, LicenseEncryptionConfig } from './encryption';
export { readLicenseVerificationConfig } from './config';
export { LicenseDataError } from './encoding';
