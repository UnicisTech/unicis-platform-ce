/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import { subscriptions } from '@/lib/subscriptions';
import { hasFeatureTier } from '@/lib/licensing/features';

describe('plan entitlements for Policy Lifecycle Management and Compliance Portal', () => {
  it('Community has neither module; Premium and Ultimate have both', () => {
    expect(subscriptions.COMMUNITY.teamFeatures.policyHub).toBeFalsy();
    expect(subscriptions.COMMUNITY.teamFeatures.compliancePortal).toBeFalsy();
    for (const plan of ['PREMIUM', 'ULTIMATE'] as const) {
      expect(subscriptions[plan].teamFeatures.policyHub).toBe(true);
      expect(subscriptions[plan].teamFeatures.compliancePortal).toBe(true);
    }
  });
});

describe('EU NIS2 Implementing Regulation framework', () => {
  it('is an Ultimate-only framework', () => {
    expect(subscriptions.COMMUNITY.avaliableISO).not.toContain(
      'eunis2_2024_2690'
    );
    expect(subscriptions.PREMIUM.avaliableISO).not.toContain(
      'eunis2_2024_2690'
    );
    expect(subscriptions.ULTIMATE.avaliableISO).toContain('eunis2_2024_2690');
    // the base EU NIS2 framework stays on Premium
    expect(subscriptions.PREMIUM.avaliableISO).toContain('eunis2');
  });
});

describe('billing page lists the modules in every language', () => {
  const locales = ['en', 'de', 'fr', 'es', 'it', 'ja', 'pt'];
  it.each(locales)('%s: Premium names the paid modules and CyFun', (lng) => {
    const file = path.join(process.cwd(), 'locales', lng, 'common.json');
    const apps = JSON.parse(fs.readFileSync(file, 'utf8')).billing.plans.premium
      .applications;
    expect(apps['4']).toBeTruthy();
    expect(apps['5']).toBeTruthy();
    expect(apps['6']).toBeTruthy();
    expect(apps['2']).toContain('CyFun');
  });
});

describe('Incident Management plan gating', () => {
  it('is available on Premium and Ultimate only', () => {
    expect(subscriptions.COMMUNITY.teamFeatures.incidentManagement).toBeFalsy();
    expect(subscriptions.PREMIUM.teamFeatures.incidentManagement).toBe(true);
    expect(subscriptions.ULTIMATE.teamFeatures.incidentManagement).toBe(true);
  });
});

it.each(['policyHub', 'incidentManagement', 'compliancePortal'] as const)(
  'requires a Premium or Ultimate entitlement for %s',
  (feature) => {
    expect(hasFeatureTier('COMMUNITY', feature)).toBe(false);
    expect(hasFeatureTier('PREMIUM', feature)).toBe(true);
    expect(hasFeatureTier('ULTIMATE', feature)).toBe(true);
  }
);
