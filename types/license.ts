import type {
  EntitlementStatus,
  HostingType,
  LicenseSource,
  PaidTier,
} from '@/lib/licensing/policy';

/** Browser-safe projection. Never add credentials or signed proofs here. */
export type TeamLicenseStatus = {
  teamId: string;
  hostingType: HostingType;
  source: LicenseSource | null;
  status: EntitlementStatus;
  effectiveTier: 'COMMUNITY' | PaidTier;
  licensedTier: PaidTier | null;
  expiresAt: string | null;
  licenseExpiresAt: string | null;
  verifiedAt: string | null;
  graceUntil: string | null;
  keyLast4: string | null;
  onlineEnabled: boolean;
};

export type LicenseManagementErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'INVALID_REQUEST'
  | 'INVALID_ORIGIN'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'METHOD_NOT_ALLOWED'
  | 'LICENSE_INVALID'
  | 'LICENSE_VERIFICATION_UNAVAILABLE'
  | 'LICENSE_MANAGEMENT_UNAVAILABLE'
  | 'LICENSE_KEY_STORAGE_UNAVAILABLE'
  | 'LICENSE_ONLINE_DISABLED'
  | 'LICENSE_NOT_ONLINE'
  | 'LICENSE_OFFLINE_UNSUPPORTED'
  | 'LICENSE_CLOCK_ERROR'
  | 'LICENSE_BUSY'
  | 'LICENSE_CONFLICT';

export type LicenseManagementResponse = {
  data: TeamLicenseStatus | null;
  error: { code: LicenseManagementErrorCode; message: string } | null;
};
