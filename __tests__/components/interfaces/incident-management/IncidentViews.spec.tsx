import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import type { PropsWithChildren } from 'react';
import type { Task, AuditLog } from 'types';
import type { TaskWithIncidentReport } from 'types/incident';
import {
  incidentActorFixture as actor,
  incidentReportFixture as report,
  incidentTaskFixture as task,
} from '../../../helpers/incident';
import common from '@/locales/en/common.json';
import incident from '@/locales/en/incident.json';
import IncidentsTable from '@/components/interfaces/incident-management/IncidentsTable';
import IncidentTaskPanel from '@/components/interfaces/incident-management/TaskPanel';
import IncidentAuditLogs from '@/components/interfaces/incident-management/audit-logs/AuditLogs';
import DeleteIncidentReport from '@/components/interfaces/incident-management/DeleteIncidentReport';
import Dashboard from '@/components/interfaces/incident-management/Dashboard';
import ModuleBadge from '@/components/shared/ModuleBadge';
import { formatIncidentDate } from '@/lib/incident/helpers';

const mockRefresh = jest.fn();
const mockMutate = jest.fn();
const mockClose = jest.fn();
const mockSuccess = jest.fn();
const mockToastError = jest.fn();
const mockFetch = jest.fn();
const mockExportXlsx = jest.fn();
const mockExportOds = jest.fn();
const mockExportCsv = jest.fn();
const mockExportHtml = jest.fn();
const mockExportPdf = jest.fn();
let mockCanRead = true;
let mockCanWrite = true;
let mockAccessLoading = false;
let mockTasks: Task[] | undefined;
let mockLoading = false;
let mockTaskError: Error | undefined;
let mockMemberError: Error | undefined;
let mockNames = new Map<string, string>();

jest.mock('next/router', () => ({
  useRouter: () => ({ query: { slug: 'test-team' } }),
}));
jest.mock('hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: (_resource: string, actions: string[]) =>
      actions.includes('update') ? mockCanWrite : mockCanRead,
    isLoading: mockAccessLoading,
    isError: false,
  }),
}));
jest.mock('hooks/useTeam', () => ({
  __esModule: true,
  default: () => ({ team: { name: 'Test team' } }),
}));
jest.mock('lib/incident/export', () => ({
  exportIncidentsXlsx: (...args: unknown[]) => mockExportXlsx(...args),
  exportIncidentsOds: (...args: unknown[]) => mockExportOds(...args),
  exportIncidentsCsv: (...args: unknown[]) => mockExportCsv(...args),
  exportIncidentsHtml: (...args: unknown[]) => mockExportHtml(...args),
  exportIncidentsPdf: (...args: unknown[]) => mockExportPdf(...args),
}));
jest.mock('hooks/useTeamTasks', () => ({
  __esModule: true,
  default: () => ({
    tasks: mockTasks,
    isLoading: mockLoading,
    isError: mockTaskError,
    mutateTasks: mockRefresh,
  }),
}));
jest.mock('hooks/useTeamMembersMap', () => ({
  __esModule: true,
  default: () => ({
    membersById: mockNames,
    isLoading: false,
    isError: mockMemberError,
  }),
}));
jest.mock('hooks/useTeamMembers', () => ({
  __esModule: true,
  default: () => ({
    members: [
      {
        userId: 'user-1',
        user: {
          id: 'user-1',
          name: 'Current reporter',
          email: 'user@example.com',
        },
      },
    ],
    isLoading: false,
    isError: undefined,
    mutateTeamMembers: async () => {},
  }),
}));
jest.mock('swr', () => ({
  mutate: (...args: unknown[]) => mockMutate(...args),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: {
    success: (...args: unknown[]) => mockSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const i18n = jest.requireActual('i18next').createInstance();
const reported: TaskWithIncidentReport = {
  ...task,
  properties: { incident_report: report },
};
const response = (
  status = 200,
  payload: unknown = { data: {}, error: null }
) => ({ status, ok: status >= 200 && status < 300, json: async () => payload });
const originalFetch = global.fetch;

function mount(element: React.ReactElement) {
  return render(element, {
    wrapper: ({ children }: PropsWithChildren) => (
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    ),
  });
}

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { common, incident } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  global.fetch = mockFetch;
});
afterAll(() => {
  global.fetch = originalFetch;
});
beforeEach(() => {
  jest.clearAllMocks();
  mockCanRead = true;
  mockCanWrite = true;
  mockAccessLoading = false;
  mockTasks = [reported];
  mockLoading = false;
  mockTaskError = undefined;
  mockMemberError = undefined;
  mockNames = new Map([['user-1', 'Current reporter']]);
  mockFetch.mockReset().mockResolvedValue(response());
  mockRefresh.mockReset().mockResolvedValue(undefined);
  mockMutate.mockReset().mockResolvedValue(undefined);
});

describe('incident table and badges', () => {
  it('renders the specified columns, localized values and a task-scoped INC link', () => {
    const edit = jest.fn();
    const remove = jest.fn();
    mount(
      <IncidentsTable
        slug="test-team"
        tasks={[reported]}
        editHandler={edit}
        deleteHandler={remove}
      />
    );
    const table = screen.getByRole('table', { name: 'Incident reports' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(10);
    expect(
      screen.getByRole('link', { name: 'Open INC-5: Incident name' })
    ).toHaveAttribute('href', '/teams/test-team/tasks/5');
    for (const label of [
      'Pending',
      'Confidentiality',
      'Unauthorised access',
      'High',
      'Customer portal',
      'Current reporter',
    ])
      expect(within(table).getByText(label)).toBeInTheDocument();
    expect(table.querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-01-15'
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit INC-5: Incident name' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete INC-5: Incident name' })
    );
    expect(edit).toHaveBeenCalledWith(reported);
    expect(remove).toHaveBeenCalledWith(reported);
  });

  it('hides mutation actions for read-only users and keeps records visible if member lookup fails', () => {
    mockCanWrite = false;
    mockNames = new Map();
    mockMemberError = new Error('offline');
    mount(
      <IncidentsTable
        slug="test-team"
        tasks={[reported]}
        editHandler={jest.fn()}
        deleteHandler={jest.fn()}
      />
    );
    expect(screen.getAllByRole('columnheader')).toHaveLength(9);
    expect(
      screen.queryByRole('button', { name: /^(Create|Edit|Delete) / })
    ).not.toBeInTheDocument();
    expect(screen.getByText('Not found')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Team members could not be loaded'
    );
    expect(screen.getByText('INC-5')).toBeInTheDocument();
  });

  it('paginates and recovers when the last page disappears after deletion', () => {
    const tasks: TaskWithIncidentReport[] = Array.from(
      { length: 11 },
      (_, index) => ({
        ...reported,
        id: index + 1,
        taskNumber: index + 1,
        title: `Incident ${index + 1}`,
      })
    );
    const props = {
      slug: 'test-team',
      editHandler: jest.fn(),
      deleteHandler: jest.fn(),
    };
    const view = mount(<IncidentsTable {...props} tasks={tasks} />);
    expect(screen.getAllByRole('row')).toHaveLength(11);
    fireEvent.click(screen.getByRole('link', { name: 'Go to next page' }));
    expect(
      screen.getByRole('link', { name: 'Open INC-11: Incident 11' })
    ).toBeInTheDocument();
    view.rerender(<IncidentsTable {...props} tasks={tasks.slice(0, 10)} />);
    expect(
      screen.getByRole('link', { name: 'Open INC-1: Incident 1' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('uses the INC label with the accessible orange module palette', () => {
    mount(<ModuleBadge propName="incident_report" />);
    expect(screen.getByText('INC')).toHaveClass(
      'bg-orange-700',
      'text-orange-100'
    );
  });

  it('formats calendar dates in UTC and handles absent or invalid legacy audit values', () => {
    expect(formatIncidentDate('2026-01-15', 'en')).toBe('Jan 15, 2026');
    expect(formatIncidentDate('2026-01-15', 'fr')).toBe(
      new Intl.DateTimeFormat('fr', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date('2026-01-15T00:00:00Z'))
    );
    expect(formatIncidentDate(undefined)).toBe('—');
    expect(formatIncidentDate('legacy')).toBe('legacy');
    expect(formatIncidentDate('2026-02-30')).toBe('2026-02-30');
    expect(formatIncidentDate('2026-01-15', 'not_a_locale')).toBe(
      'Jan 15, 2026'
    );
  });
});

describe('incident task panel', () => {
  it('shows the empty state when the report is absent or malformed', () => {
    const view = mount(
      <IncidentTaskPanel task={{ ...task, properties: {} }} slug="test-team" />
    );
    expect(
      screen.getByText('No incident report has been created for this task')
    ).toBeInTheDocument();
    view.rerender(
      <IncidentTaskPanel
        task={{ ...task, properties: { incident_report: {} } }}
        slug="test-team"
      />
    );
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('renders all field groups, false flags and retained legal text with keyboard-accessible tabs', () => {
    const nextReport = {
      ...report,
      HandlingDate: '2026-01-16',
      RootCause: 'Compromised password',
      CorrectiveActions: 'Revoke sessions',
      PreventiveActions: 'Require MFA',
      UnlawfulActDescription: 'Retained investigation',
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two jurisdictions',
    };
    mount(
      <IncidentTaskPanel
        task={{ ...task, properties: { incident_report: nextReport } }}
        slug="test-team"
      />
    );
    const tabs = screen.getByRole('tablist', {
      name: 'Incident report sections',
    });
    const details = within(tabs).getByRole('tab', { name: 'Incident Details' });
    expect(details).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Current reporter')).toBeInTheDocument();
    fireEvent.keyDown(details, { key: 'ArrowRight' });
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'Compromised password'
    );
    expect(document.activeElement).toBe(
      within(tabs).getByRole('tab', { name: 'Description & Scope' })
    );
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Revoke sessions');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Require MFA');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('No');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Yes');
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'Retained investigation'
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Two jurisdictions');
    const active = within(tabs).getByRole('tab', { selected: true });
    expect(document.getElementById(active.getAttribute('aria-controls')!)).toBe(
      screen.getByRole('tabpanel')
    );
    fireEvent.keyDown(active, { key: 'Home' });
    expect(details).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Jan 16, 2026');
  });

  it('falls back for removed reporters and does not hide the rest of a report', () => {
    mockNames = new Map();
    mount(<IncidentTaskPanel task={reported} slug="test-team" />);
    expect(screen.getByText('Not found')).toBeInTheDocument();
    expect(screen.getByText('Customer portal')).toBeInTheDocument();
  });
});

describe('incident audit history', () => {
  it('shows history after report deletion and formats enum, reporter, false and cleared values', () => {
    const logs: AuditLog[] = [
      { actor, date: 1000, event: 'created', diff: null },
      {
        actor,
        date: 2000,
        event: 'updated',
        diff: { field: 'Status', prevValue: 'pending', nextValue: 'active' },
      },
      {
        actor,
        date: 3000,
        event: 'updated',
        diff: {
          field: 'SuspectedUnlawfulAct',
          prevValue: 'true',
          nextValue: 'false',
        },
      },
      {
        actor,
        date: 4000,
        event: 'updated',
        diff: { field: 'AssetName', prevValue: 'Portal', nextValue: '' },
      },
      {
        actor,
        date: 5000,
        event: 'updated',
        diff: {
          field: 'ReporterId',
          prevValue: 'former-user',
          nextValue: 'user-1',
        },
      },
      {
        actor: { ...actor, name: 'Stored actor' },
        date: 6000,
        event: 'deleted',
        diff: null,
      },
    ];
    mockNames = new Map([['user-1', '']]);
    const view = mount(
      <IncidentAuditLogs
        task={{ ...task, properties: { incident_audit_logs: logs } }}
        slug="test-team"
      />
    );
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(
      'Stored actor'
    );
    for (const text of [
      'Pending',
      'Active',
      'Yes',
      'No',
      'Not set',
      'Portal',
      'deleted',
    ])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getAllByText('Not found').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Test Reporter').length).toBeGreaterThan(0);
    mockNames = new Map([['user-1', 'Current reporter']]);
    view.rerender(
      <IncidentAuditLogs
        task={{ ...task, properties: { incident_audit_logs: logs } }}
        slug="test-team"
      />
    );
    expect(screen.getAllByText('Current reporter').length).toBeGreaterThan(0);
  });

  it('shows the standard empty history message', () => {
    mount(
      <IncidentAuditLogs task={{ ...task, properties: {} }} slug="test-team" />
    );
    expect(screen.getByText(common['no-logs-available'])).toBeInTheDocument();
  });
});

describe('incident deletion', () => {
  const props = {
    task,
    slug: 'test-team',
    open: true,
    onOpenChange: mockClose,
    mutateTasks: mockRefresh,
  };

  it('requires confirmation and deletes only the report endpoint without client previous state', async () => {
    mount(<DeleteIncidentReport {...props} />);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(
      screen.getByRole('dialog', { name: 'Delete incident report?' })
    ).toHaveTextContent(
      'attachments, other module data and incident history are kept'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5/incident',
      { method: 'DELETE' }
    );
    expect(mockMutate).toHaveBeenCalledWith('/api/teams/test-team/tasks');
    expect(mockMutate).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5?includeComments=false'
    );
    expect(mockSuccess).toHaveBeenCalledWith('Incident report deleted');
  });

  it.each([401, 403, 404, 500])(
    'retains confirmation and reports HTTP %s errors',
    async (status) => {
      mockFetch.mockResolvedValueOnce(
        response(status, { error: { message: 'server error' } })
      );
      mount(<DeleteIncidentReport {...props} />);
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await screen.findByRole('alert');
      expect(mockClose).not.toHaveBeenCalled();
      expect(mockMutate).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    }
  );

  it('does not issue a DELETE for read-only users', () => {
    mockCanWrite = false;
    mount(<DeleteIncidentReport {...props} />);
    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('prevents duplicate deletes and dismissal during a pending operation', async () => {
    let resolve!: (value: ReturnType<typeof response>) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    mount(<DeleteIncidentReport {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deleting…' }));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    screen
      .getAllByRole('button', { name: 'Close' })
      .forEach((button) => expect(button).toBeDisabled());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(mockClose).not.toHaveBeenCalled();
    await act(async () => resolve(response()));
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
  });

  it('does not misreport a committed deletion when cache refresh fails', async () => {
    mockRefresh.mockRejectedValueOnce(new Error('offline'));
    mount(<DeleteIncidentReport {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockSuccess).toHaveBeenCalledWith('Incident report deleted');
    expect(mockToastError).toHaveBeenCalledWith(
      incident.errors['delete-refresh-failed']
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('incident dashboard integration', () => {
  it.each([
    ['Excel (.xlsx)', mockExportXlsx],
    ['OpenDocument (.ods)', mockExportOds],
    ['CSV (.csv)', mockExportCsv],
    ['HTML', mockExportHtml],
    ['PDF', mockExportPdf],
  ] as const)(
    'exports the incident table using %s',
    async (format, exporter) => {
      mount(<Dashboard />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Export' }), {
        key: 'ArrowDown',
      });
      fireEvent.click(await screen.findByRole('menuitem', { name: format }));
      await waitFor(() =>
        expect(exporter).toHaveBeenCalledWith(
          [reported],
          'Test team',
          expect.any(Function),
          mockNames
        )
      );
      expect(mockFetch).not.toHaveBeenCalled();
    }
  );

  it('reports export failure and keeps the list available for retry', async () => {
    mockExportCsv.mockRejectedValueOnce(new Error('Export failed'));
    mount(<Dashboard />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Export' }), {
      key: 'ArrowDown',
    });
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'CSV (.csv)' })
    );
    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith(common.errors.requestFailed)
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
  });

  it('shows loading and failed-load states instead of a misleading empty module', () => {
    mockLoading = true;
    mockTasks = undefined;
    const view = mount(<Dashboard />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading incidents');
    expect(
      screen.queryByText('No incidents reported yet')
    ).not.toBeInTheDocument();
    mockLoading = false;
    mockTaskError = new Error('offline');
    view.rerender(<Dashboard />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Incidents could not be loaded'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('filters malformed properties and opens the creation dialog from an empty module', async () => {
    mockTasks = [
      { ...task, properties: {} },
      { ...task, id: 2, properties: { incident_report: { invalid: true } } },
    ];
    mount(<Dashboard />);
    expect(screen.getByText('No incidents reported yet')).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Create incident report' })[0]
    );
    expect(
      await screen.findByRole('dialog', { name: 'Create incident report' })
    ).toHaveTextContent('Choose a task');
  });

  it('opens the real editing dialog with the selected report', async () => {
    mount(<Dashboard />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit INC-5: Incident name' })
    );
    expect(
      await screen.findByRole('dialog', { name: 'Edit incident report' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Asset name')).toHaveValue('Customer portal');
  });

  it('updates the list after confirmed deletion while keeping other tasks', async () => {
    const other = {
      ...task,
      id: 2,
      taskNumber: 6,
      title: 'Other task',
      properties: {},
    };
    mockTasks = [reported, other];
    mockFetch.mockImplementationOnce(async () => {
      mockTasks = [{ ...task, properties: {} }, other];
      return response();
    });
    mount(<Dashboard />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete INC-5: Incident name' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await screen.findByText('No incidents reported yet');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockTasks).toHaveLength(2);
  });

  it('allows auditor reads without create/edit/delete actions and denies missing read access', () => {
    mockCanWrite = false;
    const view = mount(<Dashboard />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Create|Edit|Delete) / })
    ).not.toBeInTheDocument();
    mockCanRead = false;
    view.rerender(<Dashboard />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      common.errors.forbiddenResource
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
