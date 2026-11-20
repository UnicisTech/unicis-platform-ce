import { sendAudit, prepareAudit, getViewerToken } from '@/lib/retraced';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import env from '@/lib/env';

const reportEvent = jest.fn();
const viewerToken = jest.fn();
jest.mock('@retracedhq/retraced', () => ({
  Client: jest.fn().mockImplementation(() => ({
    reportEvent: (...args: unknown[]) => reportEvent(...args),
    getViewerToken: (...args: unknown[]) => viewerToken(...args),
  })),
}));
jest.mock('../../lib/prisma', () => ({ prisma: {} }));
jest.mock('../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../lib/env', () => ({
  __esModule: true,
  default: {
    teamFeatures: { auditLog: true },
    retraced: {
      apiKey: 'TEST_ONLY_RETRACED_KEY',
      projectId: 'test-project',
      url: 'https://audit.example.invalid/auditlog',
    },
  },
}));
const entitlement = getTeamEntitlement as jest.Mock;
type Request = Parameters<typeof sendAudit>[0];
const request: Request = {
  action: 'team.update',
  crud: 'u',
  user: { id: 'actor-a', name: 'Test actor' },
  team: { id: 'team-a', name: 'Test team' } as Request['team'],
};
const paid = (tier: 'PREMIUM' | 'ULTIMATE') =>
  resolveEntitlement({
    teamId: 'team-a',
    hostingType: 'saas',
    license: {
      status: 'verified',
      snapshot: {
        teamId: 'team-a',
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: Date.now() - 1000,
        expiresAtMs: Date.now() + 60000,
      },
    },
    onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
  });
let errors: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  env.teamFeatures.auditLog = true;
  env.retraced.apiKey = 'TEST_ONLY_RETRACED_KEY';
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  reportEvent.mockResolvedValue('event-a');
  viewerToken.mockResolvedValue('TEST_ONLY_VIEWER_TOKEN');
  errors = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

it.each([
  'unverified',
  'invalid',
  'revoked',
  'expired',
  'clock-error',
  'grace-exhausted',
] as const)(
  'does not publish under %s state even if the caller supplies a paid billing plan',
  async (status) => {
    entitlement.mockResolvedValue({
      ...resolveEntitlement({ teamId: 'team-a' }),
      status,
    });
    const legacy = { ...request, subscriptionPlan: 'ULTIMATE' };
    await sendAudit(legacy);
    expect(reportEvent).not.toHaveBeenCalled();
  }
);
it('requires Ultimate rather than Premium', async () => {
  entitlement.mockResolvedValue(paid('PREMIUM'));
  await sendAudit(request);
  expect(reportEvent).not.toHaveBeenCalled();
});
it('publishes the existing event shape using only verified Ultimate, not billing', async () => {
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  await sendAudit({
    ...request,
    team: { ...request.team, subscription: { plan: 'COMMUNITY' } },
  } as Request);
  expect(entitlement).toHaveBeenCalledWith('team-a');
  expect(reportEvent).toHaveBeenCalledWith({
    action: 'team.update',
    crud: 'u',
    group: { id: 'team-a', name: 'Test team' },
    actor: { id: 'actor-a', name: 'Test actor' },
    created: expect.any(Date),
  });
});
it('looks up committed entitlement for every new event and observes revocation', async () => {
  entitlement
    .mockResolvedValueOnce(paid('ULTIMATE'))
    .mockResolvedValueOnce(
      resolveEntitlement({ teamId: 'team-a', license: { status: 'revoked' } })
    );
  await sendAudit(request);
  await sendAudit(request);
  expect(entitlement).toHaveBeenCalledTimes(2);
  expect(reportEvent).toHaveBeenCalledTimes(1);
});
it('allows bounded verified outage grace', async () => {
  entitlement.mockResolvedValue({ ...paid('ULTIMATE'), status: 'grace' });
  await sendAudit(request);
  expect(reportEvent).toHaveBeenCalledTimes(1);
});
it('keeps deployment disablement independent from paid eligibility', async () => {
  env.teamFeatures.auditLog = false;
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  await sendAudit(request);
  expect(reportEvent).not.toHaveBeenCalled();
  expect(entitlement).not.toHaveBeenCalled();
});
it('skips unconfigured publishing without rejecting a base operation', async () => {
  env.retraced.apiKey = undefined;
  await expect(sendAudit(request)).resolves.toBeUndefined();
  expect(entitlement).not.toHaveBeenCalled();
  expect(reportEvent).not.toHaveBeenCalled();
});
it('handles SDK rejection without exposing the error or creating an unhandled rejection', async () => {
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  reportEvent.mockRejectedValue(
    new Error('TEST_ONLY_PRIVATE_PROVIDER_CREDENTIAL')
  );
  await expect(sendAudit(request)).resolves.toBeUndefined();
  expect(errors).toHaveBeenCalledWith('[Audit] event-delivery-failed', {
    action: 'team.update',
    teamId: 'team-a',
  });
  expect(JSON.stringify(errors.mock.calls)).not.toContain('TEST_ONLY_PRIVATE');
});
it('handles preparation failure without rejecting a base operation', async () => {
  entitlement.mockRejectedValue(new Error('TEST_ONLY_PRIVATE_DATABASE_URL'));
  await expect(sendAudit(request)).resolves.toBeUndefined();
  expect(reportEvent).not.toHaveBeenCalled();
  expect(JSON.stringify(errors.mock.calls)).not.toContain('TEST_ONLY_PRIVATE');
});
it('captures a single-use deletion event before the license is removed', async () => {
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  const report = await prepareAudit({
    ...request,
    action: 'team.delete',
    crud: 'd',
  });
  expect(reportEvent).not.toHaveBeenCalled();
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  await report();
  await report();
  expect(reportEvent).toHaveBeenCalledTimes(1);
  expect(entitlement).toHaveBeenCalledTimes(1);
  expect(reportEvent.mock.calls[0][0].action).toBe('team.delete');
});
it('never upgrades an ineligible prepared event after renewal', async () => {
  const report = await prepareAudit({
    ...request,
    action: 'team.delete',
    crud: 'd',
  });
  entitlement.mockResolvedValue(paid('ULTIMATE'));
  await report();
  expect(reportEvent).not.toHaveBeenCalled();
});
it('keeps historical viewer/export token issuance independent of the paid tier', async () => {
  expect(await getViewerToken('team-a', 'actor-a')).toBe(
    'TEST_ONLY_VIEWER_TOKEN'
  );
  expect(viewerToken).toHaveBeenCalledWith('team-a', 'actor-a', true);
  expect(entitlement).not.toHaveBeenCalled();
  expect(reportEvent).not.toHaveBeenCalled();
});
it('returns a safe error when viewer token issuance fails', async () => {
  viewerToken.mockRejectedValue(
    new Error('TEST_ONLY_PRIVATE_PROVIDER_CREDENTIAL')
  );
  await expect(getViewerToken('team-a', 'actor-a')).rejects.toThrow(
    'audit-history-unavailable'
  );
});
