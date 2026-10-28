import { mockTeamMember } from './mockReqRes';

/** Shared module mocks for documentation handler specs. Call inside jest.mock factories. */
export const asRole = (role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'AUDITOR') => ({
  ...mockTeamMember,
  role,
});

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'] as const;
