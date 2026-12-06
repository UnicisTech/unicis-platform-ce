import { resolveEntitlement } from '@/lib/licensing/policy';
import { readLicenseRuntimeConfig } from '@/lib/licensing/config';

const now = Date.UTC(2026, 10, 20, 12);
const entitlement = (time: number, highWater = now, tolerance = 1000) =>
  resolveEntitlement({
    teamId: 'team',
    hostingType: 'selfhosted',
    nowMs: time,
    clockRollbackToleranceMs: tolerance,
    license: {
      status: 'verified',
      clockHighWaterAtMs: highWater,
      snapshot: {
        teamId: 'team',
        hostingType: 'selfhosted',
        source: 'OFFLINE',
        tier: 'PREMIUM',
        verifiedAtMs: now - 60000,
        expiresAtMs: now + 60000,
      },
    },
  });
it('allows configured clock skew without moving effective time backwards', () => {
  expect(entitlement(now - 1000).tier).toBe('PREMIUM');
  expect(entitlement(now - 1001)).toMatchObject({
    tier: 'COMMUNITY',
    status: 'clock-error',
  });
});
it('does not extend expiry even within the tolerated clock skew', () => {
  expect(entitlement(now + 59000, now + 60000)).toMatchObject({
    tier: 'COMMUNITY',
    status: 'expired',
  });
});
it('recovers after time is corrected, while the signed deadline remains in force', () => {
  expect(entitlement(now - 5000).status).toBe('clock-error');
  expect(entitlement(now).tier).toBe('PREMIUM');
  expect(entitlement(now + 60000).status).toBe('expired');
});
it.each([Number.NaN, -1, Number.POSITIVE_INFINITY])(
  'fails closed for an invalid high-water clock %s',
  (value) => {
    expect(entitlement(now, value).tier).toBe('COMMUNITY');
  }
);
it.each([-1, 300001, Number.NaN])(
  'fails closed for invalid rollback tolerance %s',
  (value) => {
    expect(entitlement(now, now, value).tier).toBe('COMMUNITY');
  }
);
it('defaults to self-hosted with the bundled online endpoint', () => {
  const config = readLicenseRuntimeConfig({});
  expect(config.hostingType).toBe('selfhosted');
  expect(config.baseUrl).toBe('https://licensegate-api.soc.unicis.tech');
  expect(config.clockRollbackToleranceMs).toBe(60000);
});
it('allows a custom offline issuer without an API URL when networking is prohibited', () => {
  const config = readLicenseRuntimeConfig({
    LICENSEGATE_ISSUER: 'https://offline.example.test',
    LICENSEGATE_ALLOW_NETWORK: 'false',
  });
  expect(config.baseUrl).toBe('');
  expect(config.policy).toEqual({ checkIntervalMs: 0, gracePeriodMs: 0 });
});
it('still requires the complete online configuration when outbound checks are enabled', () => {
  expect(() =>
    readLicenseRuntimeConfig({
      DEPLOYMENT_MODE: 'selfhosted',
      LICENSEGATE_ISSUER: 'https://offline.example.test',
      LICENSEGATE_ALLOW_NETWORK: 'true',
    })
  ).toThrow();
});
