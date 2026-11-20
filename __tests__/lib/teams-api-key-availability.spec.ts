import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import { getTeamAccess } from '@/lib/teams';
import { getTeamMember } from '@/models/team';
import { getSession } from '@/lib/session';
import { subscriptions } from '@/lib/subscriptions';
import env from '@/lib/env';
import { createMockReq, createMockRes } from '../helpers/mockReqRes';

const communityFeatures = { ...subscriptions.COMMUNITY.teamFeatures };

jest.mock('../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../models/team', () => ({ getTeamMember: jest.fn() }));
jest.mock('../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../lib/properties', () => ({
  parseTeamProperties: () => ({ properties: {} }),
}));
jest.mock('../../lib/env', () => ({
  __esModule: true,
  default: {
    teamFeatures: {
      apiKey: true,
      auditLog: true,
      sso: true,
      dsync: true,
      webhook: true,
    },
  },
}));
beforeEach(() => {
  jest.clearAllMocks();
  (getTeamEntitlement as jest.Mock).mockResolvedValue(
    resolveEntitlement({ teamId: 'team-a' })
  );
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
});
it.each([
  ['COMMUNITY', 'ACTIVE', true],
  ['ULTIMATE', 'PENDING', true],
  ['ULTIMATE', 'ACTIVE', false],
  ['COMMUNITY', 'ACTIVE', false],
] as const)(
  'uses deployment availability for API-key navigation: %s/%s/%s',
  async (plan, status, enabled) => {
    env.teamFeatures.apiKey = enabled;
    (getTeamMember as jest.Mock).mockResolvedValue({
      teamId: 'team-a',
      role: 'ADMIN',
      team: { id: 'team-a', subscription: { plan, status } },
    });
    const access = await getTeamAccess(createMockReq(), createMockRes(), {
      slug: 'team-a',
    });
    expect(access?.teamFeatures.apiKey).toBe(enabled);
    expect(access?.teamFeatures.sso).toBe(
      subscriptions.COMMUNITY.teamFeatures.sso
    );
    expect(subscriptions.COMMUNITY.teamFeatures).toEqual(communityFeatures);
  }
);

it.each([true, false])(
  'uses deployment availability for audit history independently of Community billing: %s',
  async (enabled) => {
    env.teamFeatures.auditLog = enabled;
    (getTeamMember as jest.Mock).mockResolvedValue({
      teamId: 'team-a',
      role: 'ADMIN',
      team: { id: 'team-a', subscription: null },
    });
    const access = await getTeamAccess(createMockReq(), createMockRes(), {
      slug: 'team-a',
    });
    expect(access?.teamFeatures.auditLog).toBe(enabled);
  }
);
