import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useApiKeys from '@/hooks/useApiKeys';

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const response = () => ({
  data: [{ id: 'key-a', name: 'Existing key' }],
  access: {
    teamId: 'team-a',
    tier: 'PREMIUM',
    status: 'verified',
    canRead: true,
    canRevoke: true,
    canCreate: true,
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
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => response(),
  }));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});
const team = { id: 'team-a', slug: 'team-a' };

it('does not enable creation before server access arrives', async () => {
  const { result } = renderHook(() => useApiKeys(team), { wrapper });
  expect(result.current.canCreate).toBe(false);
  await waitFor(() => expect(result.current.canCreate).toBe(true));
  expect(result.current.canRevoke).toBe(true);
});
it.each(['expiresAt', 'graceUntil'] as const)(
  'stops creation at %s while retaining metadata/revocation',
  async (field) => {
    jest.useFakeTimers();
    const deadline = new Date(Date.now() + 1000).toISOString();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        ...response(),
        access: { ...response().access, [field]: deadline },
      }),
    });
    const { result } = renderHook(() => useApiKeys(team), { wrapper });
    await waitFor(() => expect(result.current.canCreate).toBe(true));
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(result.current.canCreate).toBe(false);
    expect(result.current.canRevoke).toBe(true);
    expect(result.current.apiKeys).toHaveLength(1);
  }
);
it('observes revocation and renewal from the same list cache', async () => {
  const { result } = renderHook(() => useApiKeys(team), { wrapper });
  await waitFor(() => expect(result.current.canCreate).toBe(true));
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => {
      const data = response();
      data.access.canCreate = false;
      return data;
    },
  });
  await act(async () => {
    await result.current.mutate();
  });
  expect(result.current.canCreate).toBe(false);
  expect(result.current.canRevoke).toBe(true);
  fetchMock.mockResolvedValue({ ok: true, json: async () => response() });
  await act(async () => {
    await result.current.mutate();
  });
  await waitFor(() => expect(result.current.canCreate).toBe(true));
});
it('does not expose cached keys/access for a mismatched team', async () => {
  const { result } = renderHook(() => useApiKeys({ ...team, id: 'team-b' }), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.apiKeys).toEqual([]);
  expect(result.current.canCreate).toBe(false);
  expect(result.current.canRevoke).toBe(false);
});
it('fails closed when list/access cannot be fetched', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  const { result } = renderHook(() => useApiKeys(team), { wrapper });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.canCreate).toBe(false);
});
