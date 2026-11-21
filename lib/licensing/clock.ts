import type { Pool } from 'pg';

declare global {
  var unicisLicenseClockPool: Pool | undefined;
}

export type LicenseClock = (
  teamId: string,
  nowMs: number,
  initialize?: boolean
) => Promise<number | null>;

/** Commit time observations independently of an enclosing quota transaction.
 * Its rollback must not erase an observed expiry/clock floor. A separate bounded
 * connection avoids nesting acquisition from an already saturated Prisma pool.
 * This pool is lazy and unused for ordinary online licensing.
 */
export const observeLicenseClock: LicenseClock = async (
  teamId,
  nowMs,
  initialize = false
) => {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || nowMs > 253402300799000)
    throw new Error('License clock unavailable');
  if (!globalThis.unicisLicenseClockPool) {
    const { Pool } = await import('pg');
    if (!globalThis.unicisLicenseClockPool) {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error('License clock unavailable');
      const pool = new Pool({
        connectionString,
        options: '-c timezone=UTC',
        max: 1,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 1000,
        allowExitOnIdle: true,
      });
      pool.on('error', () => {
        /* A later failed observation denies paid access. */
      });
      globalThis.unicisLicenseClockPool = pool;
    }
  }
  const pool = globalThis.unicisLicenseClockPool;
  const result = await pool.query<{ clockHighWaterAt: Date }>(
    `UPDATE "TeamLicense"
     SET "clockHighWaterAt" = GREATEST("clockHighWaterAt", "verifiedAt", $2::timestamptz)
     WHERE "teamId" = $1
       AND ("source" = 'OFFLINE' OR "clockHighWaterAt" IS NOT NULL OR $3)
     RETURNING "clockHighWaterAt"`,
    [teamId, new Date(nowMs), initialize]
  );
  return result.rows[0]?.clockHighWaterAt.getTime() ?? null;
};
