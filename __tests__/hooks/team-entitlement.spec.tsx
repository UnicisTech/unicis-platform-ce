import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useTeamEntitlement, {
  useDisplayedEntitlement,
} from '@/hooks/useTeamEntitlement';
import type { TeamEntitlementView } from '@/types/entitlement';
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const view = (
  changes: Partial<TeamEntitlementView> = {}
): TeamEntitlementView => ({
  teamId: 'team-a',
  tier: 'PREMIUM',
  status: 'verified',
  expiresAt: new Date(Date.now() + 60000).toISOString(),
  graceUntil: null,
  ...changes,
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
    json: async () => ({ data: view() }),
  }));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});
it('starts without a paid grant and reads only the matching team’s safe metadata', async () => {
  const { result } = renderHook(() => useTeamEntitlement('team-a', 'team-a'), {
    wrapper,
  });
  expect(result.current.tier).toBe('COMMUNITY');
  await waitFor(() => expect(result.current.tier).toBe('PREMIUM'));
  expect(fetchMock).toHaveBeenCalledWith('/api/teams/team-a/entitlement');
});
it.each(['expiresAt', 'graceUntil'] as const)(
  'updates the displayed tier at %s without a server refresh',
  async (field) => {
    jest.useFakeTimers();
    const data = view({ [field]: new Date(Date.now() + 1000).toISOString() });
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data }) });
    const { result } = renderHook(
      () => useTeamEntitlement('team-a', 'team-a'),
      { wrapper }
    );
    await waitFor(() => expect(result.current.tier).toBe('PREMIUM'));
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(result.current.tier).toBe('COMMUNITY');
    expect(result.current.status).toBe(
      field === 'expiresAt' ? 'expired' : 'grace-exhausted'
    );
  }
);
it('does not show a stale paid grant even on the first render after its deadline', () => {
  const data = view({ expiresAt: new Date(Date.now() - 1).toISOString() });
  const { result } = renderHook(() => useDisplayedEntitlement(data, 'team-a'));
  expect(result.current.tier).toBe('COMMUNITY');
  expect(result.current.status).toBe('expired');
});
it('does not reuse an earlier clock observation for newly received expired metadata', async () => {
  jest.useFakeTimers();
  const data = view({ expiresAt: new Date(Date.now() + 1000).toISOString() });
  const { result, rerender } = renderHook(
    ({ data }: { data?: TeamEntitlementView }) =>
      useDisplayedEntitlement(data, 'team-a'),
    { initialProps: { data: undefined as TeamEntitlementView | undefined } }
  );
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  rerender({ data });
  expect(result.current.tier).toBe('COMMUNITY');
  await act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(result.current.status).toBe('expired');
});
it.each([
  { teamId: 'other-team' },
  { status: 'revoked' as const },
  { expiresAt: null },
  { expiresAt: 'invalid-date' },
  { status: 'grace' as const, graceUntil: null },
])(
  'does not trust mismatched or invalid paid display data: %j',
  async (changes) => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: view(changes) }),
    });
    const { result } = renderHook(
      () => useTeamEntitlement('team-a', 'team-a'),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tier).toBe('COMMUNITY');
  }
);
it('falls back on metadata errors without using stale paid data', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  const { result } = renderHook(() => useTeamEntitlement('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.tier).toBe('COMMUNITY');
});
it('updates tier and expiry from a refresh without a key input', async () => {
  const { result } = renderHook(() => useTeamEntitlement('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.tier).toBe('PREMIUM'));
  const renewed = view({
    tier: 'ULTIMATE',
    expiresAt: new Date(Date.now() + 120000).toISOString(),
  });
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: renewed }),
  });
  await act(async () => {
    await result.current.refresh();
  });
  await waitFor(() => expect(result.current.tier).toBe('ULTIMATE'));
  expect(result.current.expiresAt).toBe(renewed.expiresAt);
  expect(fetchMock.mock.calls.every((call) => call.length === 1)).toBe(true);
});
it('does not carry a grant across teams while the next response is pending', async () => {
  const { result, rerender } = renderHook(
    ({ teamId }) => useTeamEntitlement(teamId, teamId),
    { wrapper, initialProps: { teamId: 'team-a' } }
  );
  await waitFor(() => expect(result.current.tier).toBe('PREMIUM'));
  fetchMock.mockImplementation(() => new Promise(() => {}));
  rerender({ teamId: 'team-b' });
  expect(result.current.tier).toBe('COMMUNITY');
  expect(result.current.teamId).toBe('team-b');
});
