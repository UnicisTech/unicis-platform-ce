import { z } from 'zod';
import { parseLicenseJson } from './encoding';
import type { VerificationConfig } from './verification';
import type { HostingType, OnlinePolicy } from './policy';
import { licenseApiOrigin } from './transport';
import { unicisLicenseIssuer } from './issuer';

type Environment = Readonly<Record<string, string | undefined>>;

const releaseOnlinePolicy: OnlinePolicy = Object.freeze({
  checkIntervalMs: 60 * 60_000,
  gracePeriodMs: 72 * 3_600_000,
});

export const readLicenseHostingType = (
  env: Environment = process.env
): HostingType | undefined => {
  const mode = env.DEPLOYMENT_MODE ?? 'selfhosted';
  return mode === 'saas' || mode === 'selfhosted' ? mode : undefined;
};

export const licenseNetworkAllowed = (
  env: Environment = process.env
): boolean => {
  const value = env.LICENSEGATE_ALLOW_NETWORK;
  if (!value || value === 'true') return true;
  if (value === 'false') return false;
  throw new Error('Invalid license runtime configuration');
};

const customIssuerConfigured = (env: Environment) =>
  Boolean(
    env.LICENSEGATE_BASE_URL ||
      env.LICENSEGATE_ISSUER ||
      env.LICENSEGATE_PUBLIC_KEYS
  );

export const readLicenseRuntimeConfig = (
  env: Environment = process.env
): {
  hostingType: HostingType;
  policy: OnlinePolicy;
  baseUrl: string;
  timeoutMs: number;
  maxAttempts: number;
  transactionTimeoutMs: number;
  clockRollbackToleranceMs: number;
} => {
  try {
    const outboundEnabled = licenseNetworkAllowed(env);
    const integer = (value: string | undefined, min: number, max: number) => {
      if (value === undefined || !value.trim()) throw new Error();
      return z.coerce.number().int().min(min).max(max).parse(value);
    };
    let timeoutMs = 5000;
    let maxAttempts = 2;
    try {
      timeoutMs = integer(env.LICENSE_HTTP_TIMEOUT_MS ?? '5000', 1, 10000);
      maxAttempts = integer(env.LICENSE_HTTP_MAX_ATTEMPTS ?? '2', 1, 3);
    } catch {
      if (outboundEnabled) throw new Error();
    }
    const hostingType = readLicenseHostingType(env);
    if (!hostingType) throw new Error();
    const clockRollbackToleranceMs =
      integer(env.LICENSE_CLOCK_TOLERANCE_SECONDS ?? '60', 0, 300) * 1000;
    // Offline trust and storage work without an online endpoint.
    // Without an endpoint, existing ONLINE proofs have no online policy.
    let baseUrl = '';
    let policy: OnlinePolicy = { checkIntervalMs: 0, gracePeriodMs: 0 };
    try {
      baseUrl = licenseApiOrigin(
        customIssuerConfigured(env)
          ? env.LICENSEGATE_BASE_URL ?? ''
          : unicisLicenseIssuer.apiOrigin
      );
      policy = releaseOnlinePolicy;
    } catch {
      baseUrl = '';
      if (outboundEnabled) throw new Error();
    }
    return {
      hostingType,
      baseUrl,
      policy,
      clockRollbackToleranceMs,
      timeoutMs,
      maxAttempts,
      transactionTimeoutMs: timeoutMs * maxAttempts + 5300,
    };
  } catch {
    throw new Error('Invalid license runtime configuration');
  }
};

export const readLicenseVerificationConfig = (
  env: Readonly<Record<string, string | undefined>> = process.env
): VerificationConfig => {
  try {
    const seconds = (value: string | undefined, fallback: number) =>
      value === undefined || value === ''
        ? fallback
        : z.coerce.number().int().min(0).max(300).parse(value);
    const { issuer, publicKeys } = customIssuerConfigured(env)
      ? {
          issuer: z.string().min(1).parse(env.LICENSEGATE_ISSUER),
          publicKeys: z
            .record(z.string())
            .parse(parseLicenseJson(env.LICENSEGATE_PUBLIC_KEYS ?? '')),
        }
      : unicisLicenseIssuer;
    return {
      issuer,
      publicKeys,
      clockToleranceSeconds: seconds(env.LICENSE_CLOCK_TOLERANCE_SECONDS, 60),
      maxResponseAgeSeconds: seconds(env.LICENSE_MAX_RESPONSE_AGE_SECONDS, 60),
    };
  } catch {
    throw new Error('Invalid license verification configuration');
  }
};
