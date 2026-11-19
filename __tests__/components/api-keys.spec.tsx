import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import APIKeys from '@/components/apiKey/APIKeys';
import APIKeysContainer from '@/components/apiKey/APIKeysContainer';
import TeamTab from '@/components/team/TeamTab';
import useApiKeys from '@/hooks/useApiKeys';
import useTeam from '@/hooks/useTeam';
import { toast } from 'react-hot-toast';
import type { Team, TeamFeature } from 'types';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../../hooks/useApiKeys', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useTeam', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: (resource: string) => resource === 'team_api_key',
  }),
}));
jest.mock('../../components/team', () => ({ TeamTab: () => null }));
jest.mock('../../components/shared', () => ({
  ...jest.requireActual('../../components/shared/ManagementCard'),
  WithLoadingAndError: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  EmptyState: () => null,
  Error: () => null,
  Loading: () => null,
}));
jest.mock('../../components/shared/ConfirmationDialog', () => {
  const label = 'Confirm revoke';
  return {
    __esModule: true,
    default: ({
      visible,
      onConfirm,
    }: {
      visible: boolean;
      onConfirm: () => void;
    }) => (visible ? <button onClick={onConfirm}>{label}</button> : null),
  };
});
jest.mock('react-hot-toast', () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));
const cacheMutate = jest.fn();
jest.mock('swr', () => ({ useSWRConfig: () => ({ mutate: cacheMutate }) }));
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const mutate = jest.fn();
const team = { id: 'team-a', slug: 'team-a' } as Team;
const state = {
  apiKeys: [{ id: 'key-a', name: 'Existing key', createdAt: '2026-01-01' }],
  canCreate: true,
  canRevoke: true,
  isLoading: false,
  error: undefined,
  mutate,
};
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({
    ok: true,
    status: 201,
    json: async () => ({ data: { apiKey: 'TEST_ONLY_NEW_API_SECRET' } }),
  });
  mutate.mockResolvedValue(undefined);
  cacheMutate.mockResolvedValue(undefined);
  (useApiKeys as jest.Mock).mockReturnValue(state);
  (useTeam as jest.Mock).mockReturnValue({ team, isLoading: false });
});
afterAll(() => {
  global.fetch = originalFetch;
});
const open = () =>
  fireEvent.click(screen.getByRole('button', { name: 'create-api-key' }));
const submit = () => {
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('name'), {
    target: { value: 'My new key' },
  });
  fireEvent.submit(within(dialog).getByLabelText('name').closest('form')!);
};

it('retains the key list and revocation controls while creation is disabled', async () => {
  (useApiKeys as jest.Mock).mockReturnValue({ ...state, canCreate: false });
  render(<APIKeys team={team} />);
  expect(screen.getByText('Existing key')).toBeTruthy();
  expect(
    (
      screen.getByRole('button', {
        name: 'create-api-key',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  expect(
    (screen.getByRole('button', { name: 'revoke' }) as HTMLButtonElement)
      .disabled
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'revoke' }));
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke' }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith('/api/teams/team-a/api-keys/key-a', {
      method: 'DELETE',
    })
  );
  expect(screen.getByText('api-key-license-required')).toBeTruthy();
});
it('blocks submission from a dialog opened before license loss', () => {
  const { rerender } = render(<APIKeys team={team} />);
  open();
  (useApiKeys as jest.Mock).mockReturnValue({ ...state, canCreate: false });
  rerender(<APIKeys team={team} />);
  submit();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(
    (
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'create-api-key',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
});
it('shows a newly issued secret once, retains it on license loss, and clears it on close', async () => {
  const { rerender } = render(<APIKeys team={team} />);
  open();
  submit();
  await screen.findByText('TEST_ONLY_NEW_API_SECRET');
  expect(fetchMock.mock.calls[0][1].headers).toEqual({
    'Content-Type': 'application/json',
  });
  (useApiKeys as jest.Mock).mockReturnValue({ ...state, canCreate: false });
  rerender(<APIKeys team={team} />);
  expect(screen.getByText('TEST_ONLY_NEW_API_SECRET')).toBeTruthy();
  fireEvent.click(
    within(screen.getByRole('dialog')).getAllByRole('button', {
      name: 'close',
    })[0]
  );
  expect(screen.queryByText('TEST_ONLY_NEW_API_SECRET')).toBeNull();
});
it('revalidates metadata after a server license rejection without showing a secret', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({ error: { message: 'api-key-license-required' } }),
  });
  render(<APIKeys team={team} />);
  open();
  submit();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('api-key-license-required')
  );
  expect(mutate).toHaveBeenCalled();
  expect(screen.queryByText('TEST_ONLY_NEW_API_SECRET')).toBeNull();
});
it('handles network failure and permits an intentional retry', async () => {
  fetchMock.mockRejectedValue(new Error('Network unavailable'));
  render(<APIKeys team={team} />);
  open();
  submit();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('errors.somethingWentWrong')
  );
  expect(
    (
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'create-api-key',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(false);
});
it('aborts an old creation and does not display its secret after a team switch', async () => {
  let resolve!: (value: unknown) => void;
  fetchMock.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    })
  );
  const { rerender } = render(
    <APIKeysContainer teamFeatures={{} as TeamFeature} />
  );
  open();
  submit();
  const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  (useTeam as jest.Mock).mockReturnValue({
    team: { id: 'team-b', slug: 'team-b' },
    isLoading: false,
  });
  rerender(<APIKeysContainer teamFeatures={{} as TeamFeature} />);
  expect(signal.aborted).toBe(true);
  await act(async () => {
    resolve({
      ok: true,
      json: async () => ({ data: { apiKey: 'TEST_ONLY_OLD_TEAM_SECRET' } }),
    });
  });
  expect(screen.queryByText('TEST_ONLY_OLD_TEAM_SECRET')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('keeps the metadata navigation link after a billing downgrade', () => {
  render(
    <TeamTab
      team={team}
      activeTab="settings"
      teamFeatures={{ apiKey: true } as TeamFeature}
    />
  );
  expect(
    screen
      .getByRole('link', { name: 'settings-tabs.api-keys' })
      .getAttribute('href')
  ).toBe('/teams/team-a/api-keys');
});

it('hides the metadata navigation when deployment availability is disabled', () => {
  render(
    <TeamTab
      team={team}
      activeTab="settings"
      teamFeatures={{ apiKey: false } as TeamFeature}
    />
  );
  expect(
    screen.queryByRole('link', { name: 'settings-tabs.api-keys' })
  ).toBeNull();
});
