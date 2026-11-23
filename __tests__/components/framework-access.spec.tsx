jest.mock('hooks/useDocumentation', () => ({
  usePolicyReferences: () => ({}),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CSCSettings from '@/components/team/CSCSettings';
import IssueCscPanel from '@/components/interfaces/csc/issue-panel/CscPanel';
import CscPanel from '@/components/interfaces/csc/CscPanel';
import useFrameworkAccess from '@/hooks/useFrameworkAccess';
import { downloadSoaHtml } from '@/lib/soa/exportHtml';
import { isoOptions } from '@/lib/csc/csc-frameworks';
import { subscriptions } from '@/lib/subscriptions';
import type { ISO, Task, TeamWithSubscriptionDto } from 'types';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('next/router', () => ({
  useRouter: () => ({ query: {}, replace: jest.fn() }),
}));
jest.mock('../../hooks/useFrameworkAccess', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({ canAccess: () => true }),
}));
jest.mock('../../hooks/useISO', () => ({
  __esModule: true,
  default: () => ({ ISO: ['iso-2022'] }),
}));
jest.mock('../../hooks/useCscStatuses', () => ({
  __esModule: true,
  default: () => ({
    statuses: { 'control-a': 'planned' },
    mutateStatuses: jest.fn(),
  }),
}));
jest.mock('../../lib/matomo/client', () => ({ trackEvent: jest.fn() }));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));
jest.mock('swr', () => ({ mutate: jest.fn() }));
jest.mock('../../components/shared', () => ({
  ...jest.requireActual('../../components/shared/ManagementCard'),
  Loading: function LoadingMock() {
    return null;
  },
  FilterChipRow: function FiltersMock() {
    return null;
  },
  PerPageSelector: function PerPageMock() {
    return null;
  },
}));
jest.mock('../../components/shadcn/ui/multi-select', () => ({
  MultiSelect: function SelectMock({
    options,
    defaultValue,
    onValueChange,
  }: {
    options: { label: string; value: string; isDisabled?: boolean }[];
    defaultValue: string[];
    onValueChange: (value: string[]) => void;
  }) {
    const [selected, setSelected] = jest
      .requireActual<typeof import('react')>('react')
      .useState(defaultValue);
    return (
      <div>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={option.isDisabled}
            aria-label={option.value}
            aria-pressed={selected.includes(option.value)}
            onClick={() => {
              const next = selected.includes(option.value)
                ? selected.filter((value) => value !== option.value)
                : [...selected, option.value];
              setSelected(next);
              onValueChange(next);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  },
}));
jest.mock('../../components/interfaces/csc/CscTabs', () => ({
  __esModule: true,
  default: function TabsMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/issue-panel/ControlBlock', () => ({
  __esModule: true,
  default: function ControlMock({ control }: { control: string }) {
    return <p>{`edit:${control}`}</p>;
  },
}));
jest.mock(
  '../../components/interfaces/csc/issue-panel/ControlBlockViewOnly',
  () => ({
    __esModule: true,
    default: function ReadControlMock({ control }: { control: string }) {
      return <p>{`read:${control}`}</p>;
    },
  })
);
jest.mock('../../components/interfaces/csc', () => ({
  SectionFilter: function SectionMock() {
    return null;
  },
  StatusesTable: function TableMock({
    canWriteFramework,
    ISO,
    statuses,
  }: {
    canWriteFramework: (iso: ISO) => boolean;
    ISO: ISO;
    statuses: Record<string, string>;
  }) {
    return (
      <div>
        <span>{statuses['control-a']}</span>
        <span>
          {canWriteFramework(ISO) ? 'editable-table' : 'read-only-table'}
        </span>
      </div>
    );
  },
}));
jest.mock('../../components/interfaces/csc/CscChartsLayout', () => ({
  __esModule: true,
  default: function ChartsMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/SectionFilter', () => ({
  __esModule: true,
  default: function SectionMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/StatusFilter', () => ({
  __esModule: true,
  default: function FilterMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/SectionRail', () => ({
  SectionRail: function RailMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/StatusPromptDialog', () => ({
  __esModule: true,
  default: function PromptMock() {
    return null;
  },
}));
jest.mock('../../components/interfaces/csc/SoaExportModal', () => ({
  __esModule: true,
  default: function ExportMock({
    isOpen,
    onExport,
  }: {
    isOpen: boolean;
    onExport: (format: 'html') => void;
  }) {
    const label = 'download-html';
    return isOpen ? (
      <button onClick={() => onExport('html')}>{label}</button>
    ) : null;
  },
}));
jest.mock('../../lib/soa/exportHtml', () => ({ downloadSoaHtml: jest.fn() }));
jest.mock('../../lib/soa/exportPdf', () => ({ downloadSoaPdf: jest.fn() }));
jest.mock('../../lib/soa/exportXlsx', () => ({ downloadSoaXlsx: jest.fn() }));
jest.mock('../../lib/soa/exportOds', () => ({ downloadSoaOds: jest.fn() }));

const team = {
  id: 'team-a',
  slug: 'team-a',
  name: 'Test team',
  properties: { csc_iso: ['iso-2022'] },
  subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
} as unknown as TeamWithSubscriptionDto;
const task = {
  taskNumber: 1,
  properties: { 'csc_controls_iso-2022': ['control-a'] },
} as unknown as Task;
const fetchMock = jest.fn();
const originalFetch = global.fetch;
const access = (availableFrameworks: ISO[]) => ({
  canWriteFramework: (iso: ISO) => availableFrameworks.includes(iso),
  error: undefined,
});
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
  (useFrameworkAccess as jest.Mock).mockReturnValue(
    access(subscriptions.COMMUNITY.avaliableISO)
  );
});
afterAll(() => {
  global.fetch = originalFetch;
});
it('ignores paid billing and lets retained paid selections be removed', async () => {
  render(<CSCSettings team={team} />);
  expect(
    (screen.getByRole('button', { name: 'soc2v2' }) as HTMLButtonElement)
      .disabled
  ).toBe(true);
  expect(
    (screen.getByRole('button', { name: 'iso-2022' }) as HTMLButtonElement)
      .disabled
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'iso-2022' }));
  fireEvent.click(screen.getByRole('button', { name: 'mvsp' }));
  fireEvent.click(screen.getByRole('button', { name: 'choose' }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/teams/team-a/csc/iso',
      expect.objectContaining({ body: JSON.stringify({ iso: ['mvsp'] }) })
    )
  );
});
it('uses server Premium allocation instead of Community billing', () => {
  (useFrameworkAccess as jest.Mock).mockReturnValue(
    access(subscriptions.PREMIUM.avaliableISO)
  );
  render(<CSCSettings team={{ ...team, subscription: null }} />);
  for (const { value } of isoOptions)
    expect(
      (screen.getByRole('button', { name: value }) as HTMLButtonElement)
        .disabled
    ).toBe(!subscriptions.PREMIUM.avaliableISO.includes(value));
});
it('retains existing task controls after loss and restores editing on renewal', () => {
  (useFrameworkAccess as jest.Mock).mockReturnValue(
    access(subscriptions.PREMIUM.avaliableISO)
  );
  const props = { team, task, mutateTask: jest.fn() };
  const { rerender } = render(<IssueCscPanel {...props} />);
  expect(screen.getByText('edit:control-a')).toBeTruthy();
  (useFrameworkAccess as jest.Mock).mockReturnValue(
    access(subscriptions.COMMUNITY.avaliableISO)
  );
  rerender(<IssueCscPanel {...props} />);
  expect(screen.getByText('read:control-a')).toBeTruthy();
  expect(screen.getByText('csc-read-only')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'add-control' })).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  (useFrameworkAccess as jest.Mock).mockReturnValue(
    access(subscriptions.PREMIUM.avaliableISO)
  );
  rerender(<IssueCscPanel {...props} />);
  expect(screen.getByText('edit:control-a')).toBeTruthy();
});
it('preserves the historical dashboard and HTML export while paid edits are disabled', async () => {
  render(
    <CscPanel
      teamId={team.id}
      slug={team.slug}
      teamName={team.name}
      iso="iso-2022"
      tasks={[task]}
      mutateTasks={jest.fn()}
      enabledFrameworks={['iso-2022']}
    />
  );
  expect(screen.getByText('planned')).toBeTruthy();
  expect(screen.getByText('read-only-table')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'soa-export.button' }));
  fireEvent.click(screen.getByRole('button', { name: 'download-html' }));
  await waitFor(() =>
    expect(downloadSoaHtml).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ iso: 'iso-2022', teamName: team.name }),
        rows: expect.any(Array),
      })
    )
  );
  expect(fetchMock).not.toHaveBeenCalled();
});
