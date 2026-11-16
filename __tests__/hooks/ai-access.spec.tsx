import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useAiAccess from '@/hooks/useAiAccess';
import type { AiAccess } from '@/types/ai-access';

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const state: AiAccess = {
  teamId: 'team-a',
  tier: 'PREMIUM',
  status: 'verified',
  canExecute: true,
  expiresAt: new Date(Date.now() + 60000).toISOString(),
  graceUntil: null,
};
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
);
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: state }),
  });
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  global.fetch = originalFetch;
});

it('keeps sending disabled until verified server metadata arrives', async () => {
  const { result } = renderHook(() => useAiAccess('team-a', 'team-a'), {
    wrapper,
  });
  expect(result.current.canExecute).toBe(false);
  await waitFor(() => expect(result.current.canExecute).toBe(true));
  expect(fetchMock).toHaveBeenCalledWith('/api/teams/team-a/ai-access');
});
it('does not reuse access metadata for another team', async () => {
  const { result } = renderHook(() => useAiAccess('team-a', 'team-b'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.canExecute).toBe(false);
  expect(result.current.access).toBeUndefined();
});
it.each(['expiresAt', 'graceUntil'] as const)(
  'blocks at %s without waiting for a poll',
  async (field) => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          ...state,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
          [field]: new Date(Date.now() + 1000).toISOString(),
        },
      }),
    });
    const { result } = renderHook(() => useAiAccess('team-a', 'team-a'), {
      wrapper,
    });
    await waitFor(() => expect(result.current.canExecute).toBe(true));
    await act(async () => {
      jest.advanceTimersByTime(1100);
    });
    expect(result.current.canExecute).toBe(false);
  }
);
it('fails closed on metadata failure, even after a previous successful check', async () => {
  const { result } = renderHook(() => useAiAccess('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.canExecute).toBe(true));
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  await act(async () => {
    await result.current.refresh().catch(() => undefined);
  });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.canExecute).toBe(false);
});
it.each([
  null,
  { ...state, expiresAt: null },
  { ...state, expiresAt: 'invalid' },
  { ...state, canExecute: false },
])('does not grant from missing or invalid metadata', async (data) => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data }) });
  const { result } = renderHook(() => useAiAccess('team-a', 'team-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.canExecute).toBe(false);
});
