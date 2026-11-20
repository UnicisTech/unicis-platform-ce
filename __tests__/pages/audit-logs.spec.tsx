import { render, screen } from '@testing-library/react';
import Page, { getServerSideProps } from '@/pages/teams/[slug]/audit-logs';
import metadata from '@/pages/api/teams/[slug]/audit-access';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getViewerToken } from '@/lib/retraced';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { resolveEntitlement } from '@/lib/licensing/policy';
import useTeam from '@/hooks/useTeam';
import useAuditAccess from '@/hooks/useAuditAccess';
import env from '@/lib/env';
import type { GetServerSidePropsContext } from 'next';
import { createMockReq, createMockRes } from '../helpers/mockReqRes';

jest.mock('../../lib/prisma', () => ({
  prisma: { teamMember: { findFirst: jest.fn() } },
}));
jest.mock('../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../lib/retraced', () => ({ getViewerToken: jest.fn() }));
jest.mock('../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../lib/env', () => ({
  __esModule: true,
  default: {
    teamFeatures: { auditLog: true },
    retraced: { url: 'https://audit.example.invalid/auditlog' },
  },
}));
jest.mock('../../hooks/useTeam', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useAuditAccess', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({ canAccess: () => true }),
}));
jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: async () => ({}),
}));
jest.mock(
  'next/dynamic',
  () => () =>
    function AuditViewerMock() {
      return <div data-testid="audit-viewer" />;
    }
);
jest.mock('../../components/team', () => ({ TeamTab: () => null }));
jest.mock('../../components/shared', () => ({
  ...jest.requireActual('../../components/shared/ManagementCard'),
  Error: ({ message }: { message: string }) => (
    <div role="alert">{message}</div>
  ),
  Loading: () => null,
}));
const membership = prisma.teamMember.findFirst as jest.Mock;
const entitlement = getTeamEntitlement as jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  env.teamFeatures.auditLog = true;
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'actor-a' } });
  membership.mockResolvedValue({ teamId: 'team-a', role: 'ADMIN' });
  entitlement.mockResolvedValue(resolveEntitlement({ teamId: 'team-a' }));
  (getViewerToken as jest.Mock).mockResolvedValue('TEST_ONLY_VIEWER_TOKEN');
  (useTeam as jest.Mock).mockReturnValue({
    team: { id: 'team-a', slug: 'team-a' },
    isLoading: false,
  });
  (useAuditAccess as jest.Mock).mockReturnValue({
    canRecord: false,
    isLoading: false,
  });
});
const page = (slug: string | string[] | undefined = 'team-a') =>
  getServerSideProps({
    req: createMockReq(),
    res: createMockRes(),
    query: { slug },
    locale: 'en',
    resolvedUrl: '/teams/team-a/audit-logs',
  });
const api = async (
  slug: string | string[] | undefined = 'team-a',
  method = 'GET'
) => {
  const res = createMockRes();
  await metadata(createMockReq({ method, query: { slug } }), res);
  return res;
};
const props = {
  auditLogToken: 'TEST_ONLY_VIEWER_TOKEN',
  auditTeamId: 'team-a',
  retracedHost: 'https://audit.example.invalid/auditlog',
  error: null,
  teamFeatures: {
    auditLog: true,
    apiKey: true,
    sso: true,
    dsync: true,
    webhook: true,
  },
};

it.each(['ADMIN', 'OWNER'])(
  'retains %s historical access with no paid license or billing row',
  async (role) => {
    membership.mockResolvedValue({ teamId: 'team-a', role });
    const result = await page();
    expect(result).toHaveProperty(
      'props.auditLogToken',
      'TEST_ONLY_VIEWER_TOKEN'
    );
    expect(getViewerToken).toHaveBeenCalledWith('team-a', 'actor-a');
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it.each(['MEMBER', 'AUDITOR'])(
  'denies %s before issuing a viewer token or resolving a license',
  async (role) => {
    membership.mockResolvedValue({ teamId: 'team-a', role });
    expect(await page()).toEqual({ notFound: true });
    expect((await api())._getStatusCode()).toBe(403);
    expect(getViewerToken).not.toHaveBeenCalled();
    expect(entitlement).not.toHaveBeenCalled();
  }
);
it('denies nonmembers before any provider or license access', async () => {
  membership.mockResolvedValue(null);
  expect(await page('other-team')).toEqual({ notFound: true });
  expect((await api('other-team'))._getStatusCode()).toBe(403);
  expect(getViewerToken).not.toHaveBeenCalled();
  expect(entitlement).not.toHaveBeenCalled();
});
it('requires a real session and performs no lookup before it', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect(await page()).toEqual({ notFound: true });
  expect((await api())._getStatusCode()).toBe(401);
  expect(membership).not.toHaveBeenCalled();
});
it.each(['', ['team-a', 'team-b']])('rejects malformed slugs', async (slug) => {
  expect(await page(slug)).toEqual({ notFound: true });
  expect((await api(slug))._getStatusCode()).toBe(400);
  expect(membership).not.toHaveBeenCalled();
});
it('respects deployment availability without treating it as a paid grant', async () => {
  env.teamFeatures.auditLog = false;
  expect(await page()).toEqual({ notFound: true });
  expect((await api())._getStatusCode()).toBe(404);
  expect(getViewerToken).not.toHaveBeenCalled();
});
it('keeps viewer credentials in private/no-store SSR responses and binds them to the actual team', async () => {
  const res = createMockRes();
  const result = await getServerSideProps({
    req: createMockReq(),
    res,
    query: { slug: 'team-a' },
  } as unknown as GetServerSidePropsContext);
  expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
  expect(result).toHaveProperty('props.auditTeamId', 'team-a');
  expect(membership).toHaveBeenCalledWith({
    where: { userId: 'actor-a', team: { slug: 'team-a' } },
    select: { teamId: true, role: true },
  });
});
it('does not expose provider errors in SSR props', async () => {
  (getViewerToken as jest.Mock).mockRejectedValue(
    new Error('TEST_ONLY_PRIVATE_PROVIDER_KEY')
  );
  const result = await page();
  expect(result).toHaveProperty(
    'props.error.message',
    'audit-history-unavailable'
  );
  expect(result).toHaveProperty('props.auditLogToken', null);
  expect(JSON.stringify(result)).not.toContain('TEST_ONLY_PRIVATE');
});
it('returns safe recording metadata without any viewer token', async () => {
  const res = await api();
  expect(res._getStatusCode()).toBe(200);
  expect(res._getBody()).toEqual({
    data: {
      teamId: 'team-a',
      tier: 'COMMUNITY',
      status: 'unverified',
      canRecord: false,
      expiresAt: null,
      graceUntil: null,
    },
    error: null,
  });
  expect(res._getHeaders()['Cache-Control']).toBe('private, no-store');
  expect(getViewerToken).not.toHaveBeenCalled();
});
it.each(['PREMIUM', 'ULTIMATE'] as const)(
  'reports %s recording eligibility from verified state only',
  async (tier) => {
    entitlement.mockResolvedValue(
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
      })
    );
    const res = await api();
    expect(res._getBody().data.canRecord).toBe(tier === 'ULTIMATE');
    expect(getViewerToken).not.toHaveBeenCalled();
  }
);
it('does not leak storage failures through metadata', async () => {
  membership.mockRejectedValue(new Error('TEST_ONLY_PRIVATE_DATABASE_URL'));
  const res = await api();
  expect(res._getStatusCode()).toBe(503);
  expect(JSON.stringify(res._getBody())).not.toContain('TEST_ONLY_PRIVATE');
});
it('renders a safe unavailable state when Retraced is not configured', async () => {
  (getViewerToken as jest.Mock).mockResolvedValue(undefined);
  const result = await page();
  expect(result).toHaveProperty(
    'props.error.message',
    'audit-history-unavailable'
  );
  expect(result).toHaveProperty('props.auditLogToken', null);
});
it('rejects metadata mutation methods without issuing a token', async () => {
  expect((await api('team-a', 'POST'))._getStatusCode()).toBe(405);
  expect(getViewerToken).not.toHaveBeenCalled();
});
it('retains the existing viewer while new recording is paused', () => {
  render(<Page {...props} />);
  expect(screen.getByTestId('audit-viewer')).toBeTruthy();
  expect(screen.getByText('audit-recording-paused')).toBeTruthy();
});
it('retains history during metadata failure and renewal', () => {
  const { rerender } = render(<Page {...props} />);
  (useAuditAccess as jest.Mock).mockReturnValue({
    canRecord: false,
    error: new Error('Unavailable'),
  });
  rerender(<Page {...props} />);
  expect(screen.getByTestId('audit-viewer')).toBeTruthy();
  expect(screen.getByText('audit-access-unavailable')).toBeTruthy();
  (useAuditAccess as jest.Mock).mockReturnValue({ canRecord: true });
  rerender(<Page {...props} />);
  expect(screen.getByTestId('audit-viewer')).toBeTruthy();
  expect(screen.queryByText('audit-recording-paused')).toBeNull();
});
it('does not render a previous team viewer token during a team switch', () => {
  (useTeam as jest.Mock).mockReturnValue({
    team: { id: 'team-b', slug: 'team-b' },
    isLoading: false,
  });
  render(<Page {...props} />);
  expect(screen.queryByTestId('audit-viewer')).toBeNull();
});
