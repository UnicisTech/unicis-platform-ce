/** @jest-environment node */
import { authOptions } from '@/pages/api/auth/[...nextauth]';
import { getUser, createUser } from '@/models/user';
import { getAccount } from '@/models/account';
import { getTeam } from '@/models/team';
import { ensureTeamMember } from '@/models/membership';
import { TeamQuotaError } from '@/lib/licensing/quotas';

jest.mock('next-auth', () => ({
  __esModule: true,
  default: jest.fn(() => null),
}));
jest.mock('@next-auth/prisma-adapter', () => ({
  PrismaAdapter: () => ({ linkAccount: jest.fn() }),
}));
jest.mock('../../../lib/prisma', () => ({ prisma: {} }));
jest.mock('../../../lib/auth', () => ({
  isAuthProviderEnabled: () => false,
  verifyPassword: jest.fn(),
}));
jest.mock('../../../lib/env', () => ({
  __esModule: true,
  default: {
    appUrl: 'https://app.example.invalid',
    groupPrefix: 'unicis-',
    disableNonBusinessEmailSignup: false,
    nextAuth: { secret: 'TEST_ONLY_AUTH_SECRET' },
  },
}));
jest.mock('../../../models/user', () => ({
  getUser: jest.fn(),
  createUser: jest.fn(),
}));
jest.mock('../../../models/team', () => ({ getTeam: jest.fn() }));
jest.mock('../../../models/account', () => ({ getAccount: jest.fn() }));
jest.mock('../../../models/membership', () => ({
  ensureTeamMember: jest.fn(),
}));
jest.mock('../../../lib/recaptcha', () => ({ validateRecaptcha: jest.fn() }));
jest.mock('../../../lib/server-common', () => ({ getIpAddress: () => null }));
const signIn = authOptions.callbacks!.signIn!;
const request = {
  user: { id: 'user-a', name: 'Test user', email: 'person@example.invalid' },
  account: {
    provider: 'boxyhq-saml',
    type: 'oauth' as const,
    providerAccountId: 'test-provider',
  },
  profile: {
    requested: { tenant: 'team-a' },
    roles: ['unicis-admin'],
    groups: [],
  },
};
beforeEach(() => {
  jest.clearAllMocks();
  (getUser as jest.Mock).mockResolvedValue({
    id: 'user-a',
    name: 'Test user',
    email: 'person@example.invalid',
  });
  (getAccount as jest.Mock).mockResolvedValue({ id: 'account-a' });
  (getTeam as jest.Mock).mockResolvedValue({
    id: 'team-a',
    defaultRole: 'MEMBER',
  });
  (createUser as jest.Mock).mockResolvedValue({
    id: 'new-user-a',
    email: 'person@example.invalid',
  });
  (ensureTeamMember as jest.Mock).mockResolvedValue({ role: 'MEMBER' });
});
it('checks the shared quota mutation for an existing account newly joining through SSO', async () => {
  expect(await signIn(request)).toBe(true);
  expect(ensureTeamMember).toHaveBeenCalledWith('team-a', 'user-a', 'ADMIN');
  expect(createUser).not.toHaveBeenCalled();
});
it('returns a safe capacity error for new SSO admission denial', async () => {
  (getUser as jest.Mock).mockResolvedValue(null);
  (ensureTeamMember as jest.Mock).mockRejectedValue(
    new TeamQuotaError('maxUsers', 10)
  );
  expect(await signIn(request)).toBe('/auth/login?error=team-quota-exceeded');
  expect(ensureTeamMember).toHaveBeenCalledWith(
    'team-a',
    'new-user-a',
    'ADMIN'
  );
});
it('retries admission for a previously created global account after quota becomes available', async () => {
  (ensureTeamMember as jest.Mock).mockRejectedValueOnce(
    new TeamQuotaError('maxUsers', 10)
  );
  expect(await signIn(request)).toBe('/auth/login?error=team-quota-exceeded');
  expect(await signIn(request)).toBe(true);
  expect(ensureTeamMember).toHaveBeenCalledTimes(2);
});
it('keeps base credential login independent of team quota', async () => {
  expect(
    await signIn({
      ...request,
      account: { ...request.account, provider: 'credentials' },
    })
  ).toBe(true);
  expect(ensureTeamMember).not.toHaveBeenCalled();
  expect(getTeam).not.toHaveBeenCalled();
});
