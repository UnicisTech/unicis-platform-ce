import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import Pricing from '@/components/billing/Pricing';
import WisePaymentCard from '@/components/billing/WisePaymentCard';
import DetailsModal from '@/components/billing/DetailsModal';
import { UpgradeGate } from '@/components/shared/UpgradeGate';
import TeamPlanBadge from '@/components/team/TeamPlanBadge';
import useTeamMembers from '@/hooks/useTeamMembers';
import catalog from '../../locales/en/common.json';
import type { TeamWithSubscriptionDto } from 'types';
import type { TeamEntitlementView } from '@/types/entitlement';
import Billing from '@/pages/teams/[slug]/billing';
import useTeam from '@/hooks/useTeam';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) => {
      const text = key
        .split('.')
        .reduce<unknown>(
          (value, part) =>
            value && typeof value === 'object'
              ? (value as Record<string, unknown>)[part]
              : undefined,
          catalog
        );
      return typeof text === 'string'
        ? text.replace(/\{\{(\w+)\}\}/g, (_match, name) => values[name] ?? name)
        : key;
    },
  }),
}));
jest.mock('../../hooks/useTeamMembers', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useTeam', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({ canAccess: () => true }),
}));
jest.mock('../../hooks/useTeamEntitlement', () => ({
  ...jest.requireActual('../../hooks/useTeamEntitlement'),
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../lib/teams', () => ({ getTeamAccess: jest.fn() }));
jest.mock('../../components/team', () => ({
  TeamTab: function TabMock() {
    return null;
  },
}));
jest.mock('../../lib/matomo/client', () => ({
  trackContentInteraction: jest.fn(),
  trackVisibleContentImpressions: jest.fn(),
  trackEvent: jest.fn(),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
  toast: { success: jest.fn(), error: jest.fn() },
}));
const cacheMutate = jest.fn();
jest.mock('swr', () => ({
  ...jest.requireActual('swr'),
  useSWRConfig: () => ({ mutate: cacheMutate }),
}));
jest.mock('next/image', () => ({
  __esModule: true,
  default: function ImageMock({ src, alt }: { src: string; alt: string }) {
    return <img src={src} alt={alt} />;
  },
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: function LinkMock({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) {
    return <a href={href}>{children}</a>;
  },
}));
const team = {
  id: 'team-a',
  slug: 'team-a',
  name: 'Test team',
  subscription: {
    plan: 'ULTIMATE',
    status: 'PENDING',
    isAnnual: false,
    payments: [{ id: 'payment-a', date: '2026-11-01T00:00:00.000Z' }],
  },
} as unknown as TeamWithSubscriptionDto;
const plans = ['COMMUNITY', 'PREMIUM', 'ULTIMATE'].map((id, index) => ({
  id,
  name: id,
  description: id,
  basePrice: index * 19,
  users: '10',
  subprice: 'per user',
  applications: [],
  features: [],
  recommended: id === 'PREMIUM',
}));
const onPlanSelect = jest.fn(),
  setVisible = jest.fn(),
  fetchMock = jest.fn();
const originalFetch = global.fetch;
const card = (id: string) =>
  document.querySelector(`[data-content-name="${id}"]`)! as HTMLElement;
const label = (key: string) => catalog[key] as string;
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: { id: 'TEST_ONLY_RESPONSE' } }),
  });
  cacheMutate.mockResolvedValue(undefined);
  (useTeamMembers as jest.Mock).mockReturnValue({
    members: [{ id: 'one' }, { id: 'two' }, { id: 'three' }],
    isLoading: false,
    isError: false,
  });
  (useTeam as jest.Mock).mockReturnValue({
    team,
    isLoading: false,
    isError: false,
  });
  (useTeamEntitlement as jest.Mock).mockReturnValue({
    teamId: 'team-a',
    tier: 'COMMUNITY',
    status: 'unverified',
    isLoading: false,
    error: undefined,
  });
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});
it('marks only the licensed tier as current while showing a different pending billing request', () => {
  render(
    <Pricing
      team={team}
      plans={plans}
      licensedPlan="PREMIUM"
      canRequest
      onPlanSelect={onPlanSelect}
    />
  );
  expect(
    (
      within(card('PREMIUM')).getByRole('button', {
        name: label('licensed-plan'),
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  expect(
    within(card('ULTIMATE')).getByText(catalog.billing['requested-plan-badge'])
  ).toBeTruthy();
  fireEvent.click(within(card('ULTIMATE')).getByRole('button'));
  expect(onPlanSelect).toHaveBeenCalledWith('ULTIMATE', 'monthly');
});
it('does not call an active Ultimate billing record current when licensed access is Community', () => {
  render(
    <Pricing
      team={{
        ...team,
        subscription: { ...team.subscription!, status: 'ACTIVE' },
      }}
      plans={plans}
      licensedPlan="COMMUNITY"
      canRequest
      onPlanSelect={onPlanSelect}
    />
  );
  expect(
    within(card('COMMUNITY')).getByText(label('licensed-plan'))
  ).toBeTruthy();
  expect(
    within(card('ULTIMATE')).queryByText(label('licensed-plan'))
  ).toBeNull();
});
it('keeps pricing usable during a metadata outage without inventing a current paid plan', () => {
  render(
    <Pricing
      team={team}
      plans={plans}
      licensedPlan={null}
      canRequest
      onPlanSelect={onPlanSelect}
    />
  );
  expect(screen.queryByText(label('licensed-plan'))).toBeNull();
  fireEvent.click(within(card('PREMIUM')).getByRole('button'));
  expect(onPlanSelect).toHaveBeenCalledWith('PREMIUM', 'monthly');
});
it('retains existing billing permissions on order controls', () => {
  render(
    <Pricing
      team={team}
      plans={plans}
      licensedPlan="COMMUNITY"
      canRequest={false}
      onPlanSelect={onPlanSelect}
    />
  );
  expect(
    (within(card('PREMIUM')).getByRole('button') as HTMLButtonElement).disabled
  ).toBe(true);
  fireEvent.click(within(card('PREMIUM')).getByRole('button'));
  expect(onPlanSelect).not.toHaveBeenCalled();
});
it.each([false, true])(
  'keeps Wise totals based on the billed plan and actual team members, annual=%s',
  (annual) => {
    render(
      <WisePaymentCard
        team={{
          ...team,
          subscription: { ...team.subscription!, isAnnual: annual },
        }}
      />
    );
    expect(screen.getByText('ULTIMATE')).toBeTruthy();
    const link = screen.getByRole('link') as HTMLAnchorElement;
    const expected = annual ? 49 * 0.8 * 12 * 3 : 49 * 3;
    expect(Number(new URL(link.href).searchParams.get('amount'))).toBeCloseTo(
      expected
    );
    expect(link.href).toContain('wise.com/pay/business/unicistechou');
  }
);
it('refreshes the team billing record after a successful manual request instead of invitation state', async () => {
  render(
    <DetailsModal
      selectedSubscription="PREMIUM"
      billingPeriod="annual"
      visible
      setVisible={setVisible}
      team={team}
    />
  );
  for (const [key, value] of [
    ['company-name', 'Company'],
    ['address', 'Address'],
    ['zip-code', '00000'],
    ['vat-id', 'TEST'],
    ['email', 'customer@example.invalid'],
  ])
    fireEvent.change(screen.getByLabelText(label(key)), { target: { value } });
  fireEvent.submit(screen.getByLabelText(label('email')).closest('form')!);
  await waitFor(() =>
    expect(cacheMutate).toHaveBeenCalledWith('/api/teams/team-a')
  );
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe('/api/teams/team-a/billing');
  expect(JSON.parse(options.body)).toMatchObject({
    subscription: 'PREMIUM',
    billingPeriod: 'annual',
  });
  expect(setVisible).toHaveBeenCalledWith(false);
  expect(
    fetchMock.mock.calls.some((call) => call[0].includes('/license'))
  ).toBe(false);
});
it('does not refresh billing or close the dialog on request failure', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Denied' } }),
  });
  render(
    <DetailsModal
      selectedSubscription="PREMIUM"
      billingPeriod="monthly"
      visible
      setVisible={setVisible}
      team={team}
    />
  );
  for (const [key, value] of [
    ['company-name', 'Company'],
    ['address', 'Address'],
    ['zip-code', '00000'],
    ['vat-id', 'TEST'],
    ['email', 'customer@example.invalid'],
  ])
    fireEvent.change(screen.getByLabelText(label(key)), { target: { value } });
  fireEvent.submit(screen.getByLabelText(label('email')).closest('form')!);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  expect(cacheMutate).not.toHaveBeenCalled();
  expect(setVisible).not.toHaveBeenCalled();
});
it('drops a cached paid team badge at expiry and does not use another team’s metadata', async () => {
  jest.useFakeTimers();
  const entitlement: TeamEntitlementView = {
    teamId: 'team-a',
    tier: 'PREMIUM',
    status: 'verified',
    expiresAt: new Date(Date.now() + 1000).toISOString(),
    graceUntil: null,
  };
  const { rerender } = render(
    <TeamPlanBadge teamId="team-a" entitlement={entitlement} />
  );
  expect(screen.getByText('PREMIUM')).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(1100);
  });
  expect(screen.getByText('COMMUNITY')).toBeTruthy();
  rerender(
    <TeamPlanBadge
      teamId="team-b"
      entitlement={{
        ...entitlement,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }}
    />
  );
  expect(screen.getByText('COMMUNITY')).toBeTruthy();
});
it('shows licensing help without sending non-billing roles to a restricted page', () => {
  render(
    <UpgradeGate
      featureName="Test feature"
      description="Test description"
      requiredPlan="PREMIUM"
    />
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(
    screen.getByText(catalog['upgrade-gate']['contact-admin'])
  ).toBeTruthy();
});

const teamFeatures = {
  sso: true,
  dsync: true,
  webhook: true,
  apiKey: true,
  auditLog: true,
};
it('keeps licensed and requested plans separate on the actual billing page', () => {
  (useTeamEntitlement as jest.Mock).mockReturnValue({
    tier: 'PREMIUM',
    isLoading: false,
    error: undefined,
  });
  render(
    <Billing
      teamFeatures={teamFeatures}
      error={null}
      requestLicenseByEmail={false}
    />
  );
  expect(
    screen.getByText(`${label('licensed-plan')}:`, { selector: 'strong' })
      .parentElement?.textContent
  ).toContain('PREMIUM');
  expect(
    screen.getByText(`${label('billing-record-plan')}:`, { selector: 'strong' })
      .parentElement?.textContent
  ).toContain('ULTIMATE');
  expect(
    (within(card('PREMIUM')).getByRole('button') as HTMLButtonElement).disabled
  ).toBe(true);
});
it('keeps pricing and the Wise payment link available when license metadata is unavailable', () => {
  (useTeamEntitlement as jest.Mock).mockReturnValue({
    tier: 'COMMUNITY',
    isLoading: false,
    error: new Error('Unavailable'),
  });
  render(
    <Billing
      teamFeatures={teamFeatures}
      error={null}
      requestLicenseByEmail={false}
    />
  );
  expect(screen.getByText(catalog['entitlement-unavailable'])).toBeTruthy();
  expect(screen.getByRole('link')).toBeTruthy();
  expect(
    (within(card('PREMIUM')).getByRole('button') as HTMLButtonElement).disabled
  ).toBe(false);
});
it('closes a pending payment-order dialog when switching teams', () => {
  const { rerender } = render(
    <Billing
      teamFeatures={teamFeatures}
      error={null}
      requestLicenseByEmail={false}
    />
  );
  fireEvent.click(within(card('PREMIUM')).getByRole('button'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  (useTeam as jest.Mock).mockReturnValue({
    team: { ...team, id: 'team-b', slug: 'team-b' },
    isLoading: false,
    isError: false,
  });
  rerender(
    <Billing
      teamFeatures={teamFeatures}
      error={null}
      requestLicenseByEmail={false}
    />
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('opens a self-hosted license email addressed to Unicis with the authorized team and plan', () => {
  render(
    <Billing teamFeatures={teamFeatures} error={null} requestLicenseByEmail />
  );
  fireEvent.click(within(card('PREMIUM')).getByRole('button'));

  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('billing@unicis.tech')).toBeTruthy();
  const href = within(dialog).getByRole('link').getAttribute('href') ?? '';
  const [recipient, query] = href.split('?');
  expect(recipient).toBe('mailto:billing@unicis.tech');
  expect(new URLSearchParams(query).get('body')).toBe(
    `Team ID: ${team.id}\r\nHosting type: selfhosted\r\nRequested plan: PREMIUM\r\nBilling period: monthly`
  );
});
