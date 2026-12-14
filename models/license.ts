import type { Prisma } from '@/generated/client';
import { prisma } from '@/lib/prisma';
import { LicenseDataError } from '@/lib/licensing/encoding';
import type { LicenseCipher } from '@/lib/licensing/encryption';
import { LicenseKeyStorageError } from '@/lib/licensing/key-file';
import {
  resolveOfflineClock,
  type HostingType,
  type LicenseState,
} from '@/lib/licensing/policy';
import { observeLicenseClock, type LicenseClock } from '@/lib/licensing/clock';
import {
  getVerifiedGrantMaterial,
  getVerifiedDenialMaterial,
  hashLicenseKey,
  type LicenseVerifier,
  type VerifiedGrant,
} from '@/lib/licensing/verification';

import type { OnlineCheck, RefreshOutcome } from '@/lib/licensing/online';

// Internal projection only. The shared client omits encrypted fields by default.
const storedSelect = {
  teamId: true,
  source: true,
  keyCiphertext: true,
  verifiedToken: true,
  verifiedAt: true,
  clockHighWaterAt: true,
  lastAuthoritativeStatus: true,
  refreshUnavailable: true,
  version: true,
} as const satisfies Prisma.TeamLicenseSelect;
type StoredRow = Prisma.TeamLicenseGetPayload<{ select: typeof storedSelect }>;

export class LicenseStoreError extends Error {
  constructor(readonly code: 'CONFLICT' | 'STORAGE_FAILURE' | 'CLOCK_ERROR') {
    super('License store operation failed');
    this.name = 'LicenseStoreError';
  }
}

/** Internal server store. Session/ADMIN checks belong to iteration 7.
 * Billing data is separate; this store never updates subscriptions or payments.
 */
export const createLicenseStore = ({
  verifier,
  cipher,
  keyFile,
  db = prisma,
  observeClock = observeLicenseClock,
}: {
  verifier: LicenseVerifier;
  cipher: LicenseCipher;
  keyFile?: { exists: () => boolean; create: () => void };
  db?: Pick<typeof prisma, 'teamLicense' | '$transaction'>;
  observeClock?: LicenseClock;
}) => {
  const team = (teamId: string) => {
    if (!teamId || teamId.length > 256) throw new LicenseDataError();
  };
  const storedProof = (row: StoredRow, hostingType: HostingType) =>
    [
      cipher.decrypt(row.verifiedToken, row.teamId, 'license-proof'),
      {
        teamId: row.teamId,
        hostingType,
        source: row.source,
        verifiedAtMs: row.verifiedAt.getTime(),
      },
    ] as const;

  // Derive display fields from authenticated claims. No duplicate tier/ID/expiry
  // columns, and no raw key or proof in this public projection.
  const summarize = (row: StoredRow, hostingType: HostingType) => {
    let grant: VerifiedGrant | null = null;
    let keyLast4: string | null = null;
    try {
      grant = verifier.restore(...storedProof(row, hostingType));
      if (row.keyCiphertext)
        keyLast4 = cipher
          .decrypt(row.keyCiphertext, row.teamId, 'license-key')
          .slice(-4);
    } catch {
      grant = null;
    }
    return {
      teamId: row.teamId,
      source: row.source,
      licenseId: grant?.licenseId ?? null,
      revision: grant?.revision ?? null,
      lastLicensedTier: grant?.snapshot.tier ?? null,
      keyLast4,
      expiresAt: grant
        ? new Date(grant.snapshot.expiresAtMs).toISOString()
        : null,
      licenseExpiresAt: grant
        ? new Date(grant.licenseExpiresAtMs).toISOString()
        : null,
      verifiedAt: row.verifiedAt.toISOString(),
      lastAuthoritativeStatus:
        !grant && row.lastAuthoritativeStatus === 'VERIFIED'
          ? ('INVALID' as const)
          : row.lastAuthoritativeStatus,
    };
  };

  const state = (
    row: StoredRow | null,
    hostingType: HostingType
  ): LicenseState => {
    if (!row) return { status: 'unverified' };
    if (row.lastAuthoritativeStatus !== 'VERIFIED') {
      const statuses = {
        UNVERIFIED: 'unverified',
        INVALID: 'invalid',
        REVOKED: 'revoked',
        EXPIRED: 'expired',
        CLOCK_ERROR: 'clock-error',
      } as const;
      return { status: statuses[row.lastAuthoritativeStatus] };
    }
    try {
      return {
        status: 'verified',
        snapshot: verifier.restore(...storedProof(row, hostingType)).snapshot,
        refreshUnavailable: row.refreshUnavailable,
        ...(row.source === 'OFFLINE' && {
          clockHighWaterAtMs: row.clockHighWaterAt?.getTime(),
        }),
      };
    } catch {
      return { status: 'invalid' };
    }
  };

  const persist = async (
    tx: Prisma.TransactionClient,
    teamId: string,
    grant: VerifiedGrant,
    licenseKey?: string,
    expectedVersion?: number | null
  ) => {
    team(teamId);
    const proof = getVerifiedGrantMaterial(grant);
    const snapshot = grant.snapshot;
    if (
      snapshot.teamId !== teamId ||
      (snapshot.source === 'ONLINE' &&
        (!licenseKey || hashLicenseKey(licenseKey) !== proof.keyHash)) ||
      (snapshot.source === 'OFFLINE' && licenseKey !== undefined)
    )
      throw new LicenseDataError();
    if (keyFile && !keyFile.exists()) {
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtext('unicis-license-encryption-key'))::text;
      `;
      if (!keyFile.exists()) {
        if (await tx.teamLicense.findFirst({ select: { teamId: true } }))
          throw new LicenseKeyStorageError();
        keyFile.create();
      }
    }
    const values = {
      source: snapshot.source,
      keyCiphertext:
        snapshot.source === 'ONLINE'
          ? cipher.encrypt(licenseKey!, teamId, 'license-key')
          : null,
      verifiedToken: cipher.encrypt(proof.token, teamId, 'license-proof'),
      verifiedAt: new Date(snapshot.verifiedAtMs),
      lastAuthoritativeStatus: 'VERIFIED' as const,
      refreshUnavailable: false,
    };
    const previous = await tx.teamLicense.findUnique({
      where: { teamId },
      select: storedSelect,
    });
    if (
      expectedVersion !== undefined &&
      (previous?.version ?? null) !== expectedVersion
    )
      throw new LicenseStoreError('CONFLICT');
    if (previous) {
      // Previous signed claims are the durable revision/idempotency floor.
      // A damaged prior proof fails closed rather than guessing its claims.
      const accepted = verifier.readReplacementBaseline(
        ...storedProof(previous, snapshot.hostingType)
      );
      if (
        accepted.licenseId === grant.licenseId &&
        accepted.revision > grant.revision
      )
        throw new LicenseDataError();
      if (
        snapshot.source === 'OFFLINE' &&
        accepted.licenseId === grant.licenseId &&
        grant.revision <= accepted.revision &&
        ['REVOKED', 'INVALID', 'EXPIRED'].includes(
          previous.lastAuthoritativeStatus
        )
      )
        throw new LicenseDataError();
      if (
        accepted.licenseId === grant.licenseId &&
        accepted.proofId === grant.proofId
      )
        return summarize(previous, snapshot.hostingType);
      if (previous.verifiedAt.getTime() > snapshot.verifiedAtMs)
        throw new LicenseDataError();
    }
    if (!previous) {
      return summarize(
        await tx.teamLicense.create({
          data: {
            teamId,
            ...values,
            ...(snapshot.source === 'OFFLINE' && {
              clockHighWaterAt: new Date(snapshot.verifiedAtMs),
            }),
          },
          select: storedSelect,
        }),
        snapshot.hostingType
      );
    }
    const updated = await tx.teamLicense.updateMany({
      where: {
        teamId,
        version: previous.version,
        ...(snapshot.source === 'OFFLINE' && {
          clockHighWaterAt: previous.clockHighWaterAt,
        }),
      },
      data: {
        ...values,
        version: { increment: 1 },
        ...(snapshot.source === 'OFFLINE' && {
          clockHighWaterAt: new Date(
            Math.max(
              snapshot.verifiedAtMs,
              previous.clockHighWaterAt?.getTime() ?? 0
            )
          ),
        }),
      },
    });
    if (updated.count !== 1) throw new LicenseStoreError('CONFLICT');
    return summarize(
      await tx.teamLicense.findUniqueOrThrow({
        where: { teamId },
        select: storedSelect,
      }),
      snapshot.hostingType
    );
  };
  const storageError = (error: unknown): never => {
    if (
      error instanceof LicenseDataError ||
      error instanceof LicenseStoreError ||
      error instanceof LicenseKeyStorageError
    )
      throw error;
    const conflict =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002';
    throw new LicenseStoreError(conflict ? 'CONFLICT' : 'STORAGE_FAILURE');
  };
  return {
    async importOffline(
      teamId: string,
      token: string,
      nowMs: number,
      toleranceMs: number
    ) {
      team(teamId);
      try {
        const before = await db.teamLicense.findUnique({
          where: { teamId },
          select: { version: true },
        });
        const expectedVersion = before?.version ?? null;
        // Authenticate before any clock mutation. The second verification uses
        // the durable effective time, so reimport cannot revive an expired file.
        verifier.verifyOffline(token, {
          teamId,
          hostingType: 'selfhosted',
          nowMs,
        });
        const highWater = await observeClock(teamId, nowMs, true);
        const clock = resolveOfflineClock(
          nowMs,
          highWater ?? nowMs,
          toleranceMs
        );
        if (!clock.valid) throw new LicenseStoreError('CLOCK_ERROR');
        const grant = verifier.verifyOffline(token, {
          teamId,
          hostingType: 'selfhosted',
          nowMs: clock.nowMs,
        });
        return await db.$transaction((tx) =>
          persist(tx, teamId, grant, undefined, expectedVersion)
        );
      } catch (error) {
        return storageError(error);
      }
    },
    async save({
      teamId,
      grant,
      licenseKey,
      expectedVersion,
    }: {
      teamId: string;
      grant: VerifiedGrant;
      licenseKey?: string;
      expectedVersion?: number | null;
    }) {
      try {
        return await db.$transaction((tx) =>
          persist(tx, teamId, grant, licenseKey, expectedVersion)
        );
      } catch (error) {
        return storageError(error);
      }
    },
    async getVersion(teamId: string): Promise<number | null> {
      team(teamId);
      const row = await db.teamLicense.findUnique({
        where: { teamId },
        select: { version: true },
      });
      return row?.version ?? null;
    },
    async listOnline(afterTeamId?: string) {
      return db.teamLicense.findMany({
        where: { source: 'ONLINE' },
        orderBy: { teamId: 'asc' },
        take: 100,
        ...(afterTeamId && { cursor: { teamId: afterTeamId }, skip: 1 }),
        select: { teamId: true, verifiedAt: true },
      });
    },
    /** A bounded transaction holds only an advisory lock during HTTPS I/O.
     * Ordinary activation is not blocked; its version change supersedes this check.
     * No network I/O occurs in a request-time entitlement read.
     */
    async refreshOnline(
      teamId: string,
      hostingType: HostingType,
      check: OnlineCheck,
      options: {
        checkIntervalMs: number;
        transactionTimeoutMs: number;
        force?: boolean;
        now?: () => number;
      }
    ): Promise<RefreshOutcome> {
      team(teamId);
      try {
        return await db.$transaction(
          async (tx) => {
            const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
            SELECT pg_try_advisory_xact_lock(hashtextextended(${`unicis:license-refresh:${teamId}`}, 0)) AS locked`;
            if (!lock.locked) return { kind: 'busy' as const };
            const row = await tx.teamLicense.findUnique({
              where: { teamId },
              select: storedSelect,
            });
            if (!row || row.source !== 'ONLINE')
              return { kind: 'skipped' as const };
            const now = options.now ?? Date.now;
            if (
              !options.force &&
              now() < row.verifiedAt.getTime() + options.checkIntervalMs
            )
              return { kind: 'skipped' as const };
            let result: Awaited<ReturnType<OnlineCheck>>;
            let licenseKey = '';
            try {
              licenseKey = cipher.decrypt(
                row.keyCiphertext!,
                teamId,
                'license-key'
              );
              const previous = verifier.restore(
                ...storedProof(row, hostingType)
              );
              result = await check({
                teamId,
                hostingType,
                licenseKey,
                minimumRevision: {
                  licenseId: previous.licenseId,
                  revision: previous.revision,
                },
              });
              if (result.kind === 'denied') {
                const proof = getVerifiedDenialMaterial(result);
                if (
                  proof.teamId !== teamId ||
                  proof.hostingType !== hostingType ||
                  proof.keyHash !== hashLicenseKey(licenseKey)
                )
                  throw new LicenseDataError();
              }
            } catch {
              result = { kind: 'unavailable' };
            }
            if (result.kind === 'valid') {
              try {
                await persist(
                  tx,
                  teamId,
                  result.grant,
                  licenseKey,
                  row.version
                );
                return { kind: 'updated' as const };
              } catch (error) {
                if (
                  error instanceof LicenseStoreError &&
                  error.code === 'CONFLICT'
                )
                  return { kind: 'superseded' as const };
                // An untrusted/stale grant cannot replace the accepted state.
                if (!(error instanceof LicenseDataError)) throw error;
                result = { kind: 'unavailable' };
              }
            }
            const lastAuthoritativeStatus =
              result.kind === 'denied'
                ? result.reason === 'EXPIRED'
                  ? ('EXPIRED' as const)
                  : result.reason === 'NOT_ACTIVE'
                    ? ('REVOKED' as const)
                    : ('INVALID' as const)
                : row.lastAuthoritativeStatus;
            const written = await tx.teamLicense.updateMany({
              where: { teamId, source: 'ONLINE', version: row.version },
              data: {
                lastAuthoritativeStatus,
                refreshUnavailable: result.kind === 'unavailable',
                version: { increment: 1 },
              },
            });
            if (written.count !== 1) return { kind: 'superseded' as const };
            return result.kind === 'denied'
              ? { kind: 'denied' as const, reason: result.reason }
              : { kind: 'unavailable' as const };
          },
          { timeout: options.transactionTimeoutMs, maxWait: 5000 }
        );
      } catch (error) {
        return storageError(error);
      }
    },
    async getSummary(teamId: string, hostingType: HostingType) {
      team(teamId);
      const row = await db.teamLicense.findUnique({
        where: { teamId },
        select: storedSelect,
      });
      return row ? summarize(row, hostingType) : null;
    },
    async getState(
      teamId: string,
      hostingType: HostingType,
      reader?: Pick<Prisma.TransactionClient, 'teamLicense'>,
      nowMs = Date.now()
    ): Promise<LicenseState> {
      team(teamId);
      const query = {
        where: { teamId },
        select: storedSelect,
      };
      const row = reader
        ? await reader.teamLicense.findUnique(query)
        : await db.teamLicense.findUnique(query);
      if (row?.source === 'OFFLINE') {
        const observed = await observeClock(teamId, nowMs);
        if (observed === null) return { status: 'invalid' };
        row.clockHighWaterAt = new Date(observed);
      }
      return state(row, hostingType);
    },
    /** One committed row supplies both display and effective access state. */
    async getDetails(
      teamId: string,
      hostingType: HostingType,
      nowMs = Date.now()
    ) {
      team(teamId);
      const row = await db.teamLicense.findUnique({
        where: { teamId },
        select: storedSelect,
      });
      if (row && keyFile && !keyFile.exists())
        throw new LicenseKeyStorageError();
      if (row?.source === 'OFFLINE') {
        const observed = await observeClock(teamId, nowMs);
        if (observed === null) throw new LicenseStoreError('CONFLICT');
        row.clockHighWaterAt = new Date(observed);
      }
      return {
        summary: row ? summarize(row, hostingType) : null,
        state: state(row, hostingType),
      };
    },
    async getKey(teamId: string): Promise<string | null> {
      team(teamId);
      const row = await db.teamLicense.findUnique({
        where: { teamId },
        select: { source: true, keyCiphertext: true },
      });
      return row?.source === 'ONLINE' && row.keyCiphertext
        ? cipher.decrypt(row.keyCiphertext, teamId, 'license-key')
        : null;
    },
  };
};
