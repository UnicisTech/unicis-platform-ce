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
import { resolveEntitlement, type LicenseState } from './policy';
import { createLicensePost } from './transport';
import { createLicenseVerifier } from './verification';
import { LicenseDataError } from './encoding';

export type OfflineImportOutcome = {
  kind: 'updated' | 'invalid' | 'unsupported' | 'clock-error' | 'superseded';
};

// A database wait may cross the file deadline. Persist that observation before
// returning expiry, so a subsequent tolerated rollback cannot revive the file.
const crossedOfflineExpiry = (state: LicenseState, time: number) =>
  state.snapshot?.source === 'OFFLINE' &&
  time >= state.snapshot.expiresAtMs &&
  (state.clockHighWaterAtMs ?? 0) < state.snapshot.expiresAtMs;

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
    const time = now();
    let details = await store.getDetails(teamId, config.hostingType, time);
    if (crossedOfflineExpiry(details.state, now()))
      details = await store.getDetails(teamId, config.hostingType, now());
    const { summary, state } = details;
    const entitlement = resolveEntitlement({
      teamId,
      hostingType: config.hostingType,
      license: state,
      onlinePolicy: config.policy,
      nowMs: now(),
      clockRollbackToleranceMs: config.clockRollbackToleranceMs,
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
    const time = now();
    let state = await store.getState(teamId, config.hostingType, reader, time);
    if (crossedOfflineExpiry(state, now()))
      state = await store.getState(teamId, config.hostingType, reader, now());
    return resolveEntitlement({
      teamId,
      hostingType: config.hostingType,
      license: state,
      onlinePolicy: config.policy,
      nowMs: now(),
      clockRollbackToleranceMs: config.clockRollbackToleranceMs,
    });
  },
  async importOffline(
    teamId: string,
    token: string
  ): Promise<OfflineImportOutcome> {
    if (config.hostingType !== 'selfhosted') return { kind: 'unsupported' };
    try {
      await store.importOffline(
        teamId,
        token,
        now(),
        config.clockRollbackToleranceMs
      );
      return { kind: 'updated' };
    } catch (error) {
      if (error instanceof LicenseDataError) return { kind: 'invalid' };
      if (error instanceof LicenseStoreError) {
        if (error.code === 'CONFLICT') return { kind: 'superseded' };
        if (error.code === 'CLOCK_ERROR') return { kind: 'clock-error' };
      }
      throw error;
    }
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
  // Do not even construct an HTTPS transport for an offline-only deployment.
  const check: OnlineCheck =
    licenseNetworkAllowed() && config.baseUrl
      ? createOnlineLicenseClient({
          accountId: trust.accountId,
          verifier,
          post: createLicensePost(config.baseUrl, config.timeoutMs),
          maxAttempts: config.maxAttempts,
        })
      : async () => ({ kind: 'unavailable' });
  runtime = createLicenseRuntime({
    config,
    store,
    check,
    allowNetwork: licenseNetworkAllowed,
  });
  return runtime;
};
