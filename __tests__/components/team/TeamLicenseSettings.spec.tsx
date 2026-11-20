import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import TeamLicenseSettings from '@/components/team/TeamLicenseSettings';
import catalog from '../../../locales/en/license.json';
import type { TeamLicenseStatus } from '@/types/license';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key.split('.').reduce((value, part) => value?.[part], catalog),
    i18n: { language: 'en' },
  }),
}));
const status: TeamLicenseStatus = {
  teamId: 'team-a',
  hostingType: 'saas',
  source: 'ONLINE',
  status: 'verified',
  effectiveTier: 'PREMIUM',
  licensedTier: 'PREMIUM',
  keyLast4: '1234',
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  licenseExpiresAt: new Date(Date.now() + 86400000).toISOString(),
  verifiedAt: '2026-11-12T12:00:00.000Z',
  graceUntil: null,
  onlineEnabled: true,
};
const payload = (data = status) => ({ data, error: null });
const respond = (body: unknown, ok = true) =>
  Promise.resolve({ ok, json: async () => body } as Response);
const fetchMock = jest.fn();
const mount = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <TeamLicenseSettings teamId="team-a" teamSlug="team-a" />
    </SWRConfig>
  );
const originalFetch = global.fetch;
function PublicTierProbe() {
  const { tier } = useTeamEntitlement('team-a', 'team-a');
  return <p>{`view:${tier}`}</p>;
}
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  fetchMock.mockImplementation(() => respond(payload()));
});
afterAll(() => {
  global.fetch = originalFetch;
});

it('refreshes already-mounted public entitlement consumers after activation without copying the key', async () => {
  let current = status;
  fetchMock.mockImplementation((url, options) => {
    if (options?.method === 'POST')
      current = {
        ...status,
        effectiveTier: 'ULTIMATE',
        licensedTier: 'ULTIMATE',
      };
    if (url.endsWith('/entitlement'))
      return respond({
        data: {
          teamId: current.teamId,
          tier: current.effectiveTier,
          status: current.status,
          expiresAt: current.expiresAt,
          graceUntil: current.graceUntil,
        },
      });
    return respond(payload(current));
  });
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <TeamLicenseSettings teamId="team-a" teamSlug="team-a" />
      <PublicTierProbe />
    </SWRConfig>
  );
  await screen.findByText('view:PREMIUM');
  fireEvent.change(screen.getByLabelText('License key'), {
    target: { value: 'TEST_ONLY_ACTIVATION_KEY' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Replace license' }));
  await screen.findByText('view:ULTIMATE');
  for (const [, options] of fetchMock.mock.calls.filter(([url]) =>
    url.endsWith('/entitlement')
  ))
    expect(JSON.stringify(options ?? {})).not.toContain(
      'TEST_ONLY_ACTIVATION_KEY'
    );
});

it('shows the issuer binding, confirmed status and only a masked stored key', async () => {
  mount();
  expect(await screen.findByText('••••1234')).toBeTruthy();
  expect(screen.getByText('team-a')).toBeTruthy();
  expect(screen.getByText('Hosted by Unicis (SaaS)')).toBeTruthy();
  expect(await screen.findByText('Valid')).toBeTruthy();
  expect(screen.getByLabelText('License key').getAttribute('type')).toBe(
    'password'
  );
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('clears the candidate input, posts it in the body and displays the returned status', async () => {
  mount();
  await screen.findByText('••••1234');
  fetchMock.mockImplementation((_url, options) =>
    options?.method === 'POST'
      ? respond(
          payload({
            ...status,
            effectiveTier: 'ULTIMATE',
            licensedTier: 'ULTIMATE',
          })
        )
      : respond(payload())
  );
  const input = screen.getByLabelText('License key') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'TEST_ONLY_CANDIDATE' } });
  fireEvent.click(screen.getByRole('button', { name: 'Replace license' }));
  await screen.findByText('License activated.');
  expect(input.value).toBe('');
  expect(screen.getAllByText('Ultimate')).toHaveLength(2);
  const [url, options] = fetchMock.mock.calls.find(
    ([, options]) => options?.method === 'POST'
  );
  expect(url).toBe('/api/teams/team-a/license');
  expect(JSON.parse(options.body)).toEqual({
    licenseKey: 'TEST_ONLY_CANDIDATE',
  });
  expect(options.headers['X-Unicis-License-Request']).toBe('1');
});
it('refreshes a denied recheck and keeps the last licensed tier separate from current Community', async () => {
  mount();
  await screen.findByText('••••1234');
  fetchMock.mockImplementation((_url, options) =>
    options?.method === 'POST'
      ? respond(
          {
            data: null,
            error: {
              code: 'LICENSE_INVALID',
              message: 'TEST_ONLY_MUST_NOT_RENDER',
            },
          },
          false
        )
      : respond(
          payload({ ...status, status: 'revoked', effectiveTier: 'COMMUNITY' })
        )
  );
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  await screen.findByText('Revoked');
  expect(screen.getByText('Community')).toBeTruthy();
  expect(screen.getByText('Premium')).toBeTruthy();
  expect(screen.queryByText('TEST_ONLY_MUST_NOT_RENDER')).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe(catalog.errors.invalid);
  const [url, options] = fetchMock.mock.calls.find(
    ([, options]) => options?.method === 'POST'
  );
  expect(url).toBe('/api/teams/team-a/license/recheck');
  expect(options.body).toBe('{}');
});
it('allows activation on Community without requiring an existing paid key', async () => {
  fetchMock.mockImplementation(() =>
    respond(
      payload({
        ...status,
        source: null,
        status: 'unverified',
        effectiveTier: 'COMMUNITY',
        licensedTier: null,
        keyLast4: null,
        verifiedAt: null,
        expiresAt: null,
        licenseExpiresAt: null,
      })
    )
  );
  mount();
  await screen.findByText('No verified license');
  fireEvent.change(screen.getByLabelText('License key'), {
    target: { value: 'TEST_ONLY_NEW' },
  });
  expect(
    (
      screen.getByRole('button', {
        name: 'Activate license',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(false);
  expect(
    (screen.getByRole('button', { name: 'Check again' }) as HTMLButtonElement)
      .disabled
  ).toBe(true);
});
it('disables online mutations when networking is disabled', async () => {
  fetchMock.mockImplementation(() =>
    respond(payload({ ...status, onlineEnabled: false }))
  );
  mount();
  await screen.findByText(catalog['online-disabled']);
  expect(
    (screen.getByLabelText('License key') as HTMLInputElement).disabled
  ).toBe(true);
  expect(
    (screen.getByRole('button', { name: 'Check again' }) as HTMLButtonElement)
      .disabled
  ).toBe(true);
});
it('does not show data from a mismatched team and handles unavailable status', async () => {
  fetchMock.mockImplementationOnce(() =>
    respond(payload({ ...status, teamId: 'team-b' }))
  );
  mount();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  expect(screen.queryByText('••••1234')).toBeNull();
  expect(
    (
      screen.getByRole('button', {
        name: 'Activate license',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
});
it('offers a status retry after a failed request without reflecting server details', async () => {
  fetchMock.mockImplementation(() =>
    respond({ error: { message: 'TEST_ONLY_INTERNAL_DETAIL' } }, false)
  );
  mount();
  await screen.findByRole('alert');
  expect(screen.queryByText('TEST_ONLY_INTERNAL_DETAIL')).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
