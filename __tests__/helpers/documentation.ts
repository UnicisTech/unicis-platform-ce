import { mockTeamMember } from './mockReqRes';

/** Shared module mocks for documentation handler specs. Call inside jest.mock factories. */
export const asRole = (
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR',
  plan: 'COMMUNITY' | 'PREMIUM' | 'ULTIMATE' = 'PREMIUM'
) => ({
  ...mockTeamMember,
  role,
  team: {
    ...mockTeamMember.team,
    subscription: plan === 'COMMUNITY' ? null : { plan, status: 'ACTIVE' },
  },
});

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'] as const;
