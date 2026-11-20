import { createLicenseStore, LicenseStoreError } from '@/models/license';
import type { Prisma } from '@/generated/client';
import type { TeamLicenseStatus } from '@/types/license';
import {
  licenseNetworkAllowed,
  readLicenseRuntimeConfig,
  readLicenseVerificationConfig,
} from './config';
import { createLicenseCipher, readLicenseEncryptionConfig } from './encryption';
import {
  createOnlineLicenseClient,
  type OnlineCheck,
  type RefreshOutcome,
} from './online';
import { resolveEntitlement } from './policy';
import { createLicensePost } from './transport';
import { createLicenseVerifier } from './verification';

/** No process-local entitlement cache: every read observes committed DB state. */
export const createLicenseRuntime = ({
  config,
  store,
  check,
  allowNetwork,
  now = Date.now,
}: {
  config: ReturnType<typeof readLicenseRuntimeConfig>;
  store: ReturnType<typeof createLicenseStore>;
  check: OnlineCheck;
  allowNetwork: () => boolean;
  now?: () => number;
}) => ({
  policy: config.policy,
  listOnline: store.listOnline,
  async status(teamId: string): Promise<TeamLicenseStatus> {
    const { summary, state } = await store.getDetails(
      teamId,
      config.hostingType
    );
    const entitlement = resolveEntitlement({
      teamId,
      hostingType: config.hostingType,
      license: state,
      onlinePolicy: config.policy,
      nowMs: now(),
    });
    return {
      teamId,
      hostingType: config.hostingType,
      source: summary?.source ?? null,
      status: entitlement.status,
      effectiveTier: entitlement.tier,
      licensedTier: summary?.lastLicensedTier ?? null,
      expiresAt: summary?.expiresAt ?? null,
      licenseExpiresAt: summary?.licenseExpiresAt ?? null,
      verifiedAt: summary?.verifiedAt ?? null,
      graceUntil:
        entitlement.graceUntilMs === undefined
          ? null
          : new Date(entitlement.graceUntilMs).toISOString(),
      keyLast4: summary?.keyLast4 ?? null,
      onlineEnabled: allowNetwork(),
    };
  },
  async entitlement(
    teamId: string,
    reader?: Pick<Prisma.TransactionClient, 'teamLicense'>
  ) {
    return resolveEntitlement({
      teamId,
      hostingType: config.hostingType,
      license: await store.getState(teamId, config.hostingType, reader),
      onlinePolicy: config.policy,
      nowMs: now(),
    });
  },
  async refresh(teamId: string, force = false): Promise<RefreshOutcome> {
    if (!allowNetwork()) return { kind: 'disabled' };
    return store.refreshOnline(teamId, config.hostingType, check, {
      checkIntervalMs: config.policy.checkIntervalMs,
      transactionTimeoutMs: config.transactionTimeoutMs,
      force,
      now,
    });
  },
  /** Internal primitive; the management API authenticates the real team ADMIN. */
  async activate(teamId: string, licenseKey: string): Promise<RefreshOutcome> {
    if (!allowNetwork()) return { kind: 'disabled' };
    const expectedVersion = await store.getVersion(teamId);
    const result = await check({
      teamId,
      hostingType: config.hostingType,
      licenseKey,
    });
    if (result.kind !== 'valid') return result;
    try {
      await store.save({
        teamId,
        grant: result.grant,
        licenseKey,
        expectedVersion,
      });
      return { kind: 'updated' };
    } catch (error) {
      if (error instanceof LicenseStoreError && error.code === 'CONFLICT')
        return { kind: 'superseded' };
      throw error;
    }
  },
});

let runtime: ReturnType<typeof createLicenseRuntime> | undefined;
/** Lazy construction. Worker dispatch checks network permission before calling. */
export const getLicenseRuntime = () => {
  if (runtime) return runtime;
  const config = readLicenseRuntimeConfig();
  const trust = readLicenseVerificationConfig();
  const verifier = createLicenseVerifier(trust);
  const store = createLicenseStore({
    verifier,
    cipher: createLicenseCipher(readLicenseEncryptionConfig()),
  });
  const check = createOnlineLicenseClient({
    accountId: trust.accountId,
    verifier,
    post: createLicensePost(config.baseUrl, config.timeoutMs),
    maxAttempts: config.maxAttempts,
  });
  runtime = createLicenseRuntime({
    config,
    store,
    check,
    allowNetwork: licenseNetworkAllowed,
  });
  return runtime;
};
