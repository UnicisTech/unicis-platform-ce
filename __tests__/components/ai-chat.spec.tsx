import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import AiChat from '@/components/shared/shell/AiChat';
import useTeam from '@/hooks/useTeam';
import useAiAccess from '@/hooks/useAiAccess';
import toast from 'react-hot-toast';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('next/router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../hooks/useTeam', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({ canAccess: () => true }),
}));
jest.mock('../../hooks/useAiAccess', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
jest.mock('remark-gfm', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const refresh = jest.fn();
const team = {
  id: 'team-a',
  slug: 'team-a',
  subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
};
const state = { canExecute: true, isLoading: false, error: undefined, refresh };
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      data: { response: { role: 'assistant', content: 'Existing answer' } },
    }),
  });
  refresh.mockResolvedValue(undefined);
  (useTeam as jest.Mock).mockReturnValue({ team, isLoading: false });
  (useAiAccess as jest.Mock).mockReturnValue(state);
  Element.prototype.scrollIntoView = jest.fn();
});
afterAll(() => {
  global.fetch = originalFetch;
});
const open = () =>
  fireEvent.click(screen.getByRole('button', { name: 'ai-chatbot' }));
const send = () => {
  fireEvent.change(
    screen.getByRole('textbox', { name: 'ai-type-a-question' }),
    { target: { value: 'My question' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'ai-send' }));
};

it.each([
  { ...state, canExecute: false },
  { ...state, canExecute: false, isLoading: true },
  { ...state, canExecute: false, error: new Error('unavailable') },
])(
  'does not send while unlicensed, loading or unavailable despite active Ultimate billing',
  async (access) => {
    (useAiAccess as jest.Mock).mockReturnValue(access);
    render(<AiChat />);
    open();
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'ai-send' }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    fireEvent.submit(input.closest('form')!);
    expect(fetchMock).not.toHaveBeenCalled();
  }
);
it('uses licensed server access even when billing is Community and retains history after revocation', async () => {
  (useTeam as jest.Mock).mockReturnValue({
    team: { ...team, subscription: { plan: 'COMMUNITY' } },
    isLoading: false,
  });
  const { rerender } = render(<AiChat />);
  open();
  send();
  await screen.findByText('Existing answer');
  expect(fetchMock.mock.calls[0][0]).toBe('/api/chatbot?slug=team-a');
  (useAiAccess as jest.Mock).mockReturnValue({ ...state, canExecute: false });
  rerender(<AiChat />);
  expect(screen.getByText('My question')).toBeTruthy();
  expect(screen.getByText('Existing answer')).toBeTruthy();
  expect(screen.getByText('ai-license-read-only')).toBeTruthy();
  expect((screen.getByRole('textbox') as HTMLInputElement).disabled).toBe(true);
  (useAiAccess as jest.Mock).mockReturnValue(state);
  rerender(<AiChat />);
  expect((screen.getByRole('textbox') as HTMLInputElement).disabled).toBe(
    false
  );
  expect(screen.getByText('Existing answer')).toBeTruthy();
});
it('blocks duplicate submissions while the request is in flight', async () => {
  let resolve!: (value: unknown) => void;
  fetchMock.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    })
  );
  render(<AiChat />);
  open();
  send();
  fireEvent.submit(screen.getByRole('textbox').closest('form')!);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async () => {
    resolve({
      ok: true,
      json: async () => ({
        data: { response: { role: 'assistant', content: 'Done' } },
      }),
    });
  });
});
it('retains history on a server license denial and revalidates access', async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({ error: { message: 'ai-license-required' } }),
  });
  render(<AiChat />);
  open();
  send();
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('ai-license-required')
  );
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.getByText('My question')).toBeTruthy();
});
it('clears the chat and aborts a pending response on team switch', async () => {
  let resolve!: (value: unknown) => void;
  fetchMock.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    })
  );
  const { rerender } = render(<AiChat />);
  open();
  send();
  const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  (useTeam as jest.Mock).mockReturnValue({
    team: { id: 'team-b', slug: 'team-b' },
    isLoading: false,
  });
  rerender(<AiChat />);
  expect(signal.aborted).toBe(true);
  open();
  await act(async () => {
    resolve({
      ok: true,
      json: async () => ({
        data: { response: { role: 'assistant', content: 'Old team answer' } },
      }),
    });
  });
  expect(screen.queryByText('My question')).toBeNull();
  expect(screen.queryByText('Old team answer')).toBeNull();
});
