/** @jest-environment node */
import {
  evaluateAccess,
  getQuotaLimit,
  getRequiredTier,
  resolveEntitlement,
  type AccessOperation,
  type AccessTarget,
  type Entitlement,
  type LicenseState,
  type PaidTier,
  type ResolveEntitlementInput,
  type VerifiedLicenseSnapshot,
} from '@/lib/licensing/server';
import type { Action, Resource, RoleType } from '@/lib/permissions';

const NOW = Date.UTC(2026, 10, 9, 12);
const HOUR = 60 * 60 * 1000;
const TEAM = 'team-1';
const onlinePolicy = { checkIntervalMs: HOUR, gracePeriodMs: 24 * HOUR };

// Test-only internal state, not a substitute for the verifier in iteration 3.
const snapshot = (
  overrides: Partial<VerifiedLicenseSnapshot> = {}
): VerifiedLicenseSnapshot => ({
  teamId: TEAM,
  hostingType: 'saas',
  source: 'ONLINE',
  tier: 'PREMIUM',
  verifiedAtMs: NOW,
  expiresAtMs: NOW + 48 * HOUR,
  ...overrides,
});

const licensed = (
  overrides: Partial<ResolveEntitlementInput> = {}
): Entitlement =>
  resolveEntitlement({
    teamId: TEAM,
    hostingType: 'saas',
    authority: 'LICENSEGATE',
    license: { status: 'verified', snapshot: snapshot() },
    onlinePolicy,
    nowMs: NOW,
    ...overrides,
  });

const access = ({
  entitlement,
  target = { kind: 'feature', name: 'assetManagement' },
  operation = 'write',
  action = 'update',
  resource = 'asset_settings',
  membership = { teamId: TEAM, role: 'ADMIN' },
}: {
  entitlement: Entitlement;
  target?: AccessTarget;
  operation?: AccessOperation;
  action?: Action;
  resource?: Resource;
  membership?: { teamId: string; role: RoleType } | null;
}) =>
  evaluateAccess({
    entitlement,
    target,
    operation,
    action,
    resource,
    membership,
  });

describe('licensing authority and legacy rollout', () => {
  it('defaults to existing legacy plan resolution without any license/configuration', () => {
    const input = { teamId: TEAM };
    expect(resolveEntitlement(input)).toMatchObject({
      authority: 'LEGACY',
      status: 'legacy',
      tier: 'COMMUNITY',
    });
    expect(
      resolveEntitlement({
        ...input,
        subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
      })
    ).toMatchObject({ authority: 'LEGACY', tier: 'ULTIMATE' });
    expect(
      resolveEntitlement({
        ...input,
        subscription: { plan: 'PREMIUM', status: 'PENDING' },
      }).tier
    ).toBe('COMMUNITY');
  });

  it('does not switch authority merely because a verified snapshot is present', () => {
    expect(
      resolveEntitlement({
        teamId: TEAM,
        license: { status: 'verified', snapshot: snapshot() },
      })
    ).toMatchObject({ authority: 'LEGACY', tier: 'COMMUNITY' });
  });

  it('never falls back to billing or a legacy environment threshold in LicenseGate mode', () => {
    const entitlement = licensed({
      license: null,
      subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
      legacyAssetRequiredPlan: 'COMMUNITY',
    });
    expect(entitlement).toMatchObject({
      tier: 'COMMUNITY',
      status: 'unverified',
      legacyAssetRequiredPlan: null,
    });
    expect(access({ entitlement })).toEqual({
      allowed: false,
      reason: 'license-required',
      requiredTier: 'ULTIMATE',
    });
  });

  it('keeps the asset threshold override in legacy mode only', () => {
    const entitlement = resolveEntitlement({
      teamId: TEAM,
      legacyAssetRequiredPlan: 'PREMIUM',
      subscription: { plan: 'PREMIUM', status: 'ACTIVE' },
    });
    expect(access({ entitlement })).toEqual({ allowed: true });
    expect(
      access({ entitlement: licensed({ legacyAssetRequiredPlan: 'PREMIUM' }) })
    ).toMatchObject({ allowed: false, requiredTier: 'ULTIMATE' });
  });

  it.each(['unexpected', null])(
    'rejects a malformed authority %p instead of treating it as legacy',
    (authority) => {
      expect(() =>
        resolveEntitlement({
          teamId: TEAM,
          authority: authority as ResolveEntitlementInput['authority'],
          subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
        })
      ).toThrow('Unknown licensing authority');
    }
  );
});

describe('trusted state, bindings, expiry, and grace', () => {
  it.each(['PREMIUM', 'ULTIMATE'] as const)(
    'resolves a verified %s snapshot',
    (tier) => {
      expect(
        licensed({
          license: { status: 'verified', snapshot: snapshot({ tier }) },
        })
      ).toMatchObject({ tier, status: 'verified', source: 'ONLINE' });
    }
  );

  it.each([
    { teamId: 'another-team' },
    { hostingType: 'selfhosted' as const },
    { source: 'OFFLINE' as const },
    { tier: 'ENTERPRISE' as PaidTier },
    { expiresAtMs: Number.NaN },
    { expiresAtMs: Number.POSITIVE_INFINITY },
    { verifiedAtMs: -1 },
    { expiresAtMs: NOW },
  ])('fails closed on mismatched or malformed state: %o', (override) => {
    expect(
      licensed({
        license: { status: 'verified', snapshot: snapshot(override) },
      })
    ).toMatchObject({ tier: 'COMMUNITY', status: 'invalid', source: null });
  });

  it('requires an explicit hosting type and a snapshot for paid access', () => {
    expect(licensed({ hostingType: undefined }).tier).toBe('COMMUNITY');
    expect(licensed({ license: { status: 'verified' } }).tier).toBe(
      'COMMUNITY'
    );
  });

  it.each([
    'invalid',
    'revoked',
    'expired',
    'unverified',
    'clock-error',
  ] as const)(
    'does not resurrect %s through an old snapshot or a later network error',
    (status) => {
      expect(
        licensed({
          subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
          license: { status, snapshot: snapshot(), refreshUnavailable: true },
        })
      ).toMatchObject({ tier: 'COMMUNITY', status });
    }
  );

  it('does not grant grace to a never-verified license', () => {
    expect(
      licensed({ license: { status: 'unverified', refreshUnavailable: true } })
    ).toMatchObject({ tier: 'COMMUNITY', status: 'unverified' });
  });

  it('enforces expiry locally at the exact deadline, even without a new check', () => {
    expect(licensed({ nowMs: NOW + 48 * HOUR })).toMatchObject({
      tier: 'COMMUNITY',
      status: 'expired',
    });
  });

  it('treats stale online state as grace even if the refresh worker has stopped', () => {
    expect(licensed({ nowMs: NOW + HOUR - 1 }).status).toBe('verified');
    expect(licensed({ nowMs: NOW + HOUR })).toMatchObject({
      tier: 'PREMIUM',
      status: 'grace',
      graceUntilMs: NOW + 24 * HOUR,
    });
    expect(licensed({ nowMs: NOW + 24 * HOUR })).toMatchObject({
      tier: 'COMMUNITY',
      status: 'grace-exhausted',
    });
  });

  it('anchors outage grace to the last successful verification and caps it at expiry', () => {
    const state: LicenseState = {
      status: 'verified',
      snapshot: snapshot({ expiresAtMs: NOW + 2 * HOUR }),
      refreshUnavailable: true,
    };
    expect(licensed({ license: state, nowMs: NOW + HOUR })).toMatchObject({
      status: 'grace',
      verifiedAtMs: NOW,
      graceUntilMs: NOW + 2 * HOUR,
    });
    expect(licensed({ license: state, nowMs: NOW + 2 * HOUR })).toMatchObject({
      tier: 'COMMUNITY',
      status: 'expired',
    });
    expect(state.snapshot?.verifiedAtMs).toBe(NOW);
  });

  it('supports no outage grace without disabling a fresh successful check', () => {
    const policy = { checkIntervalMs: HOUR, gracePeriodMs: 0 };
    expect(licensed({ onlinePolicy: policy }).tier).toBe('PREMIUM');
    expect(
      licensed({
        onlinePolicy: policy,
        license: {
          status: 'verified',
          snapshot: snapshot(),
          refreshUnavailable: true,
        },
      }).tier
    ).toBe('COMMUNITY');
  });

  it.each([
    undefined,
    { checkIntervalMs: 0, gracePeriodMs: HOUR },
    { checkIntervalMs: HOUR, gracePeriodMs: -1 },
    { checkIntervalMs: Number.NaN, gracePeriodMs: HOUR },
  ])(
    'fails closed for missing or invalid online timing configuration: %o',
    (policy) => {
      expect(licensed({ onlinePolicy: policy }).tier).toBe('COMMUNITY');
    }
  );

  it('supports offline state without online timing configuration or outage grace', () => {
    const state: LicenseState = {
      status: 'verified',
      snapshot: snapshot({ source: 'OFFLINE', hostingType: 'selfhosted' }),
      refreshUnavailable: true,
    };
    expect(
      licensed({
        hostingType: 'selfhosted',
        license: state,
        onlinePolicy: undefined,
      })
    ).toMatchObject({ tier: 'PREMIUM', status: 'verified', source: 'OFFLINE' });
    expect(
      licensed({
        hostingType: 'selfhosted',
        license: state,
        nowMs: NOW + 48 * HOUR,
      })
    ).toMatchObject({ tier: 'COMMUNITY', status: 'expired' });
  });

  it.each([NOW - 1, Number.NaN])(
    'does not grant access for an invalid/rolled-back clock: %s',
    (nowMs) => {
      expect(licensed({ nowMs })).toMatchObject({
        tier: 'COMMUNITY',
        status: 'clock-error',
      });
    }
  );
});

describe('feature, framework, and resource permissions', () => {
  it('keeps Premium below Ultimate while allowing its existing paid features', () => {
    const entitlement = licensed();
    expect(access({ entitlement })).toMatchObject({
      allowed: false,
      requiredTier: 'ULTIMATE',
    });
    for (const name of ['aiChat', 'apiKeyManagement'] as const) {
      expect(
        access({ entitlement, target: { kind: 'feature', name } })
      ).toEqual({ allowed: true });
    }
    const ultimate = licensed({
      license: { status: 'verified', snapshot: snapshot({ tier: 'ULTIMATE' }) },
    });
    expect(access({ entitlement: ultimate })).toEqual({ allowed: true });
    expect(
      access({
        entitlement: ultimate,
        target: { kind: 'feature', name: 'auditLog' },
      })
    ).toEqual({ allowed: true });
  });

  it.each(['read', 'basicExport'] as const)(
    'preserves authorized %s after paid access loss',
    (operation) => {
      const entitlement = licensed({
        license: { status: 'revoked', snapshot: snapshot() },
      });
      expect(
        access({
          entitlement,
          action: 'read',
          resource: 'asset_dashboard',
          operation,
        })
      ).toEqual({ allowed: true });
      expect(access({ entitlement })).toMatchObject({
        allowed: false,
        reason: 'license-required',
      });
    }
  );

  it('keeps legacy read gating until the team explicitly switches to LicenseGate', () => {
    const entitlement = resolveEntitlement({ teamId: TEAM });
    expect(
      access({
        entitlement,
        operation: 'read',
        action: 'read',
        resource: 'asset_dashboard',
      })
    ).toMatchObject({ allowed: false, reason: 'license-required' });
  });

  it.each([
    'sso',
    'directorySync',
    'webhooks',
    'tasks',
    'privacy',
    'riskManagement',
    'learning',
    'teamManagement',
  ] as const)('retains the base %s feature without a license', (name) => {
    expect(
      access({
        entitlement: licensed({ license: null }),
        target: { kind: 'feature', name },
      })
    ).toEqual({ allowed: true });
  });

  it('keeps framework-specific allocation rather than paywalling the whole module', () => {
    const community = licensed({ license: null });
    for (const name of ['gdpr', 'mvsp'] as const) {
      expect(
        access({ entitlement: community, target: { kind: 'framework', name } })
      ).toEqual({ allowed: true });
    }
    expect(
      access({
        entitlement: community,
        target: { kind: 'framework', name: 'iso-2022' },
      })
    ).toMatchObject({ allowed: false, requiredTier: 'PREMIUM' });
    expect(
      access({
        entitlement: licensed(),
        target: { kind: 'framework', name: 'iso-2022' },
      })
    ).toEqual({ allowed: true });
    expect(
      access({
        entitlement: licensed(),
        target: { kind: 'framework', name: 'soc2v2' },
      })
    ).toMatchObject({ allowed: false, requiredTier: 'ULTIMATE' });
  });

  it.each([
    null,
    { teamId: 'another-team', role: 'ADMIN' as const },
    { teamId: TEAM, role: 'AUDITOR' as const },
  ])(
    'checks membership and resource permission before revealing tier requirements: %o',
    (membership) => {
      expect(access({ entitlement: licensed(), membership })).toEqual({
        allowed: false,
        reason: 'permission-denied',
      });
    }
  );

  it('allows an auditor an existing permitted read but not a paid mutation', () => {
    const membership = { teamId: TEAM, role: 'AUDITOR' as const };
    const entitlement = licensed({ license: { status: 'expired' } });
    expect(
      access({
        entitlement,
        membership,
        resource: 'asset_dashboard',
        action: 'read',
        operation: 'read',
      })
    ).toEqual({ allowed: true });
    expect(access({ entitlement, membership })).toEqual({
      allowed: false,
      reason: 'permission-denied',
    });
  });

  it('rejects an empty team binding even when both contexts contain it', () => {
    expect(
      access({
        entitlement: resolveEntitlement({ teamId: '' }),
        membership: { teamId: '', role: 'ADMIN' },
        target: { kind: 'feature', name: 'tasks' },
      })
    ).toEqual({ allowed: false, reason: 'permission-denied' });
  });

  it('does not let a write permission masquerade as retained read/export access', () => {
    expect(
      access({ entitlement: licensed({ license: null }), operation: 'read' })
    ).toEqual({ allowed: false, reason: 'invalid-operation' });
  });

  it('requires paid access for execution even if the resource action is read', () => {
    expect(
      access({
        entitlement: licensed({ license: null }),
        action: 'read',
        resource: 'asset_dashboard',
        operation: 'execute',
      })
    ).toMatchObject({ allowed: false, reason: 'license-required' });
  });

  it.each([
    { kind: 'feature', name: '__proto__' },
    { kind: 'feature', name: 'unknown-feature' },
    { kind: 'framework', name: 'unknown-framework' },
    { kind: 'unexpected', name: 'assetManagement' },
  ])('rejects an unknown target even for read access: %o', (target) => {
    expect(getRequiredTier(target as AccessTarget)).toBeNull();
    expect(
      access({
        entitlement: licensed(),
        target: target as AccessTarget,
        action: 'read',
        operation: 'read',
      })
    ).toEqual({ allowed: false, reason: 'unknown-target' });
  });
});

describe('quota lookup', () => {
  it('rejects unknown quota names instead of returning an unbounded value', () => {
    expect(() => getQuotaLimit(licensed(), '__proto__' as 'maxUsers')).toThrow(
      'Unknown plan quota'
    );
  });

  it.each([
    [null, { maxUsers: 10, maxAdmins: 1, maxFrameworks: 1 }],
    ['PREMIUM', { maxUsers: 150, maxAdmins: 5, maxFrameworks: 3 }],
    ['ULTIMATE', { maxUsers: 1000000, maxAdmins: 1000000, maxFrameworks: 100 }],
  ] as const)('retains server quota definitions for %s', (tier, expected) => {
    const entitlement = licensed({
      license: tier
        ? { status: 'verified', snapshot: snapshot({ tier }) }
        : null,
    });
    expect(entitlement.quotas).toEqual(expected);
    expect(getQuotaLimit(entitlement, 'maxUsers')).toBe(expected.maxUsers);
  });

  it('uses base quotas after downgrade and protects shared policy state from mutation', () => {
    const entitlement = licensed({
      license: { status: 'revoked', snapshot: snapshot({ tier: 'ULTIMATE' }) },
    });
    expect(getQuotaLimit(entitlement, 'maxUsers')).toBe(10);
    expect(Reflect.set(entitlement.quotas, 'maxUsers', 9999)).toBe(false);
    expect(Reflect.set(entitlement, 'tier', 'ULTIMATE')).toBe(false);
    expect(licensed({ license: null }).quotas.maxUsers).toBe(10);
  });
});
