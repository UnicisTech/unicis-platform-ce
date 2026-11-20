import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useAuditAccess from '@/hooks/useAuditAccess';

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const data = () => ({
  data: {
    teamId: 'team-a',
    tier: 'ULTIMATE',
    status: 'verified',
    canRecord: true,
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
    json: async () => data(),
  }));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});
it('starts with no recording grant and uses only team-bound server metadata', async () => {
  const { result } = renderHook(() => useAuditAccess('team-a', 'team-a'), {
    wrapper,
  });
  expect(result.current.canRecord).toBe(false);
  await waitFor(() => expect(result.current.canRecord).toBe(true));
  expect(fetchMock).toHaveBeenCalledWith('/api/teams/team-a/audit-access');
});
it.each(['expiresAt', 'graceUntil'])(
  'stops showing recording eligibility at %s',
  async (field) => {
    jest.useFakeTimers();
    const deadline = new Date(Date.now() + 1000).toISOString();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        ...data(),
        data: { ...data().data, [field]: deadline },
      }),
    });
    const { result } = renderHook(() => useAuditAccess('team-a', 'team-a'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.canRecord).toBe(true));
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(result.current.canRecord).toBe(false);
  }
);
it('does not reuse a different team grant', async () => {
  const { result } = renderHook(() => useAuditAccess('team-b', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.canRecord).toBe(false);
});
it('fails closed on a metadata error', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  const { result } = renderHook(() => useAuditAccess('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.canRecord).toBe(false);
});
