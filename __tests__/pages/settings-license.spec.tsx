import { render, screen } from '@testing-library/react';
import Settings, { getServerSideProps } from '@/pages/teams/[slug]/settings';
import { getTeamAccess } from '@/lib/teams';
import type { GetServerSidePropsContext } from 'next';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: jest.fn(async () => ({})),
}));
jest.mock('../../lib/teams', () => ({ getTeamAccess: jest.fn() }));
jest.mock('hooks/useTeam', () => ({
  __esModule: true,
  default: () => ({ team: { id: 'team-a', slug: 'team-a' } }),
}));
jest.mock('../../components/shared', () => ({
  Error: () => null,
  Loading: () => null,
}));
jest.mock('../../components/shared/AccessControl', () => ({
  AccessControl: () => null,
}));
jest.mock('../../components/team', () => ({
  TeamTab: () => null,
  TeamSettings: () => null,
  CSCSettings: () => null,
}));
jest.mock('../../components/team/TeamLicenseSettings', () => ({
  __esModule: true,
  default: () => <div data-testid="license-card" />,
}));

it.each(['ADMIN', 'OWNER', 'MEMBER', 'AUDITOR'])(
  'exposes the license card only for the real ADMIN: %s',
  async (role) => {
    (getTeamAccess as jest.Mock).mockResolvedValue({
      teamFeatures: {},
      team: { id: 'team-a' },
      teamMember: { role },
    });
    const response = await getServerSideProps({
      locale: 'en',
    } as GetServerSidePropsContext);
    if (!('props' in response) || !response.props)
      throw new Error('Missing settings props');
    render(
      <Settings
        teamFeatures={response.props.teamFeatures}
        licenseAdminTeamId={response.props.licenseAdminTeamId}
      />
    );
    expect(Boolean(screen.queryByTestId('license-card'))).toBe(
      role === 'ADMIN'
    );
  }
);
it('does not render a previous team administrator card during a team switch', () => {
  render(<Settings teamFeatures={{}} licenseAdminTeamId="team-b" />);
  expect(screen.queryByTestId('license-card')).toBeNull();
});
