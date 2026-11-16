import { renderHook, act, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import useAssetAccess from '@/hooks/useAssetAccess';
import useCanAccess from '@/hooks/useCanAccess';
import usePermissions from '@/hooks/usePermissions';
import type { AssetAccess } from '@/types/asset-access';

jest.mock('../../hooks/usePermissions', () => ({
  __esModule: true,
  default: jest.fn(),
}));
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const access: AssetAccess = {
  teamId: 'team-a',
  tier: 'COMMUNITY',
  status: 'expired',
  canRead: true,
  canReadSettings: true,
  licensed: false,
  canWrite: false,
  expiresAt: null,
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
    json: async () => ({ data: access }),
  });
  (usePermissions as jest.Mock).mockReturnValue({
    permissions: [
      { resource: 'team_fleet_query', actions: '*' },
      { resource: 'team_fleet_node', actions: '*' },
      { resource: 'team', actions: '*' },
      { resource: 'team_fleet_connect', actions: '*' },
    ],
  });
});
afterEach(() => {
  jest.useRealTimers();
});
afterAll(() => {
  global.fetch = originalFetch;
});

it('retains reads, navigation, security revocation and base team writes while hiding paid mutations', async () => {
  const { result } = renderHook(() => useCanAccess('team-a'), { wrapper });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(result.current.canAccess('team_fleet_query', ['read'])).toBe(true);
  expect(result.current.canAccess('team_fleet_query', ['read', 'update'])).toBe(
    true
  );
  expect(result.current.canAccess('team_fleet_query', ['create'])).toBe(false);
  expect(result.current.canAccess('team_fleet_node', ['delete'])).toBe(false);
  expect(result.current.canAccess('team_fleet_connect', ['delete'])).toBe(true);
  expect(result.current.canAccess('team', ['update'])).toBe(true);
});
it('permits licensed mutation controls only after server state arrives', async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        ...access,
        licensed: true,
        canWrite: true,
        tier: 'ULTIMATE',
        status: 'verified',
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      },
    }),
  });
  const { result } = renderHook(() => useCanAccess('team-a'), { wrapper });
  await waitFor(() =>
    expect(result.current.canAccess('team_fleet_query', ['create'])).toBe(true)
  );
});
it('turns mutation controls off at the signed expiry without waiting for a poll', async () => {
  jest.useFakeTimers();
  const expiry = Date.now() + 1000;
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        ...access,
        licensed: true,
        canWrite: true,
        tier: 'ULTIMATE',
        status: 'verified',
        expiresAt: new Date(expiry).toISOString(),
      },
    }),
  });
  const { result } = renderHook(() => useAssetAccess('team-a'), { wrapper });
  await waitFor(() => expect(result.current.canWrite).toBe(true));
  await act(async () => {
    jest.advanceTimersByTime(1100);
  });
  expect(result.current.canWrite).toBe(false);
});
it('fails closed for mutation controls when the metadata request fails', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'Unavailable' } }),
  });
  const { result } = renderHook(() => useAssetAccess('team-a'), { wrapper });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.canWrite).toBe(false);
});
