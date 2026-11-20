import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useFrameworkAccess from '@/hooks/useFrameworkAccess';
import { subscriptions } from '@/lib/subscriptions';
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const payload = () => ({
  data: {
    teamId: 'team-a',
    tier: 'PREMIUM',
    status: 'verified',
    availableFrameworks: subscriptions.PREMIUM.avaliableISO,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    graceUntil: null,
  },
});
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
);
beforeEach(() => {
  global.fetch = fetchMock;
  fetchMock.mockReset().mockImplementation(async () => ({
    ok: true,
    json: async () => payload(),
  }));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});
it('uses only matching metadata and retains Community while loading', async () => {
  const { result } = renderHook(() => useFrameworkAccess('team-a', 'team-a'), {
    wrapper,
  });
  expect(result.current.canWriteFramework('mvsp')).toBe(true);
  expect(result.current.canWriteFramework('iso-2022')).toBe(false);
  await waitFor(() =>
    expect(result.current.canWriteFramework('iso-2022')).toBe(true)
  );
  expect(result.current.canWriteFramework('soc2v2')).toBe(false);
  expect(fetchMock).toHaveBeenCalledWith('/api/teams/team-a/framework-access');
});
it.each(['expiresAt', 'graceUntil'])(
  'removes paid affordances at %s without removing Community',
  async (field) => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ...payload().data,
          [field]: new Date(Date.now() + 1000).toISOString(),
        },
      }),
    });
    const { result } = renderHook(
      () => useFrameworkAccess('team-a', 'team-a'),
      { wrapper }
    );
    await waitFor(() =>
      expect(result.current.canWriteFramework('iso-2022')).toBe(true)
    );
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(result.current.canWriteFramework('iso-2022')).toBe(false);
    expect(result.current.canWriteFramework('gdpr')).toBe(true);
  }
);
it('does not reuse a grant for a different team', async () => {
  const { result } = renderHook(() => useFrameworkAccess('team-b', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.canWriteFramework('iso-2022')).toBe(false);
  expect(result.current.canWriteFramework('mvsp')).toBe(true);
});
it('keeps Community on metadata errors', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  const { result } = renderHook(() => useFrameworkAccess('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.availableFrameworks).toEqual(
    subscriptions.COMMUNITY.avaliableISO
  );
});
it('stops using a previous team grant immediately after switching teams', async () => {
  const { result, rerender } = renderHook(
    ({ teamId }) => useFrameworkAccess(teamId, teamId),
    { wrapper, initialProps: { teamId: 'team-a' } }
  );
  await waitFor(() =>
    expect(result.current.canWriteFramework('iso-2022')).toBe(true)
  );
  rerender({ teamId: 'team-b' });
  expect(result.current.canWriteFramework('iso-2022')).toBe(false);
});
