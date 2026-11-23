import '@testing-library/jest-dom';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import type { GetServerSidePropsContext } from 'next';
import type { Task } from 'types';
import common from '@/locales/en/common.json';
import incident from '@/locales/en/incident.json';
import {
  incidentActorFixture as actor,
  incidentReportFixture as report,
  incidentTaskFixture as task,
} from '../../../helpers/incident';
import TaskPage, {
  getServerSideProps as getTaskProps,
} from '@/pages/teams/[slug]/tasks/[taskNumber]';
import { getServerSideProps as getIncidentProps } from '@/pages/teams/[slug]/incident-management';

const mockRefresh = jest.fn();
const mockMutate = jest.fn();
const mockFetch = jest.fn();
const mockTeamAccess = jest.fn();
const mockAllowed = jest.fn();
const mockTranslations = jest.fn();
let mockCanWrite = true;
let mockTask: Task;

jest.mock('next/router', () => ({
  useRouter: () => ({ query: { slug: 'test-team', taskNumber: '5' } }),
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: (...args: unknown[]) => mockTranslations(...args),
}));
jest.mock('lib/teams', () => ({
  getTeamAccess: (...args: unknown[]) => mockTeamAccess(...args),
}));
jest.mock('models/user', () => ({
  isAllowed: (...args: unknown[]) => mockAllowed(...args),
}));
jest.mock('hooks/useTask', () => ({
  __esModule: true,
  default: () => ({
    task: mockTask,
    isLoading: false,
    isError: undefined,
    mutateTask: mockRefresh,
  }),
}));
jest.mock('hooks/useTeam', () => ({
  __esModule: true,
  default: () => ({
    team: { slug: 'test-team' },
    isLoading: false,
    isError: undefined,
  }),
}));
jest.mock('hooks/useISO', () => ({
  __esModule: true,
  default: () => ({ ISO: [] }),
}));
jest.mock('hooks/useRpaCreation', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: (_resource: string, actions: string[]) =>
      !actions.includes('update') || mockCanWrite,
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('hooks/useTeamMembersMap', () => ({
  __esModule: true,
  default: () => ({
    membersById: new Map([['user-1', 'Current reporter']]),
    isLoading: false,
    isError: undefined,
  }),
}));
jest.mock('hooks/useTeamMembers', () => ({
  __esModule: true,
  default: () => ({
    members: [
      { userId: 'user-1', user: { id: 'user-1', name: 'Current reporter' } },
    ],
    isLoading: false,
    isError: undefined,
    mutateTeamMembers: async () => {},
  }),
}));
jest.mock('swr', () => ({
  __esModule: true,
  default: () => ({ data: undefined, isLoading: false, mutate: jest.fn() }),
  mutate: (...args: unknown[]) => mockMutate(...args),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));
// Keep the actual task tab, incident components and dialogs. Unrelated modules
// are omitted so these tests exercise the integration without their API calls.
jest.mock('components/shared', () => ({
  ...jest.requireActual('components/shared/ManagementCard'),
  Error: () => null,
  Loading: () => null,
  TaskRecurrenceBadge: () => null,
}));
jest.mock('components/interfaces/Task', () => ({
  TaskTab: jest.requireActual('components/interfaces/Task/TaskTab').default,
  CommentsTab: jest.requireActual('components/interfaces/Task/CommentsTab')
    .default,
  Attachments: () => null,
  Comments: () => null,
  TaskDetails: () => null,
  TaskAuditLogs: () => null,
}));
jest.mock('components/interfaces/csc', () => ({
  CscPanel: () => null,
  CscAuditLogs: () => null,
}));
jest.mock('components/interfaces/rpa', () => ({
  RpaPanel: () => null,
  RpaAuditLogs: () => null,
  CreateProcedureTest: () => null,
}));
jest.mock('components/interfaces/risk-management', () => ({
  CreateRiskManagementRisk: () => null,
  RiskManagementTaskPanel: () => null,
  RmAuditLogs: () => null,
}));
jest.mock('components/interfaces/tia', () => ({
  TiaAuditLogs: () => null,
  TiaPanel: () => null,
  CreateProcedure: () => null,
}));
jest.mock('components/interfaces/pia', () => ({
  CreatePiaRisk: () => null,
  PiaPanel: () => null,
  PiaAuditLogs: () => null,
}));

const i18n = jest.requireActual('i18next').createInstance();
const originalFetch = global.fetch;
const context = {
  req: {},
  res: {},
  query: { slug: 'test-team' },
  locale: 'en',
  resolvedUrl: '/teams/test-team/incident-management',
} as unknown as GetServerSidePropsContext;
const mount = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <TaskPage />
    </I18nextProvider>
  );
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
  mockCanWrite = true;
  mockTask = { ...task, properties: { incident_report: report } };
  mockRefresh.mockReset().mockResolvedValue(undefined);
  mockMutate.mockReset().mockResolvedValue(undefined);
  mockFetch.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: { task }, error: null }),
  });
  mockTeamAccess.mockReset().mockResolvedValue({
    teamMember: { role: 'MEMBER' },
    teamFeatures: { incidentManagement: true },
  });
  mockAllowed.mockReset().mockReturnValue(true);
  mockTranslations.mockReset().mockResolvedValue({ translated: true });
});

describe('incident integration in task details', () => {
  it('opens the incident tab by keyboard with linked panels and edits the existing report', async () => {
    mount();
    const modules = screen.getByRole('tablist', { name: common.module });
    fireEvent.keyDown(within(modules).getByRole('tab', { name: 'Overview' }), {
      key: 'End',
    });
    const tab = within(modules).getByRole('tab', { name: 'Incident Report' });
    expect(tab).toHaveFocus();
    expect(tab).toHaveAttribute('aria-selected', 'true');
    const panel = document.getElementById(tab.getAttribute('aria-controls')!)!;
    expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    expect(within(panel).getByText('Customer portal')).toBeInTheDocument();
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Edit incident report' })
    );
    expect(
      await screen.findByRole('dialog', { name: 'Edit incident report' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Asset name')).toHaveValue('Customer portal');
    expect(screen.queryByText('Choose a task')).not.toBeInTheDocument();
  });

  it('offers creation directly for the current task when no report exists', async () => {
    mockTask = { ...task, properties: {} };
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Incident Report' }));
    expect(
      screen.getByText(common['incident-has-not-been-created-for-this-task'])
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Delete/ })
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create incident report' })
    );
    expect(
      await screen.findByRole('dialog', { name: 'Create incident report' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Choose a task')).not.toBeInTheDocument();
  });

  it('deletes the report from the task page and keeps incident history in Activity', async () => {
    mockFetch.mockImplementationOnce(async () => {
      mockTask = {
        ...task,
        properties: {
          incident_audit_logs: [
            { actor, date: Date.now(), event: 'deleted', diff: null },
          ],
        },
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { task: mockTask }, error: null }),
      };
    });
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Incident Report' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete INC-5: Incident name' })
    );
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' })
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(
      screen.getByRole('button', { name: 'Create incident report' })
    ).toBeInTheDocument();
    expect(mockRefresh).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getByText(common['incident-audit-logs'])).toBeInTheDocument();
    expect(screen.getByText('deleted')).toBeInTheDocument();
    expect(screen.getByText('Current reporter')).toBeInTheDocument();
  });

  it('lets auditors read the report without mutation controls', () => {
    mockCanWrite = false;
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Incident Report' }));
    const panel = document.getElementById('task-panel-incident-management')!;
    expect(within(panel).getByText('Customer portal')).toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: /incident report|Delete/ })
    ).not.toBeInTheDocument();
  });
});

describe('incident page server access and translations', () => {
  it.each(['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'])(
    'requires incident read access and plan for team role %s',
    async (role) => {
      mockTeamAccess.mockResolvedValueOnce({
        teamMember: { role },
        teamFeatures: { incidentManagement: true },
      });
      expect(await getIncidentProps(context)).toEqual({
        props: { translated: true },
      });
      expect(mockTeamAccess).toHaveBeenCalledWith(
        context.req,
        context.res,
        context.query
      );
      expect(mockAllowed).toHaveBeenCalledWith(role, 'incident', 'read');
      expect(mockTranslations).toHaveBeenCalledWith('en', [
        'common',
        'incident',
      ]);
    }
  );

  it('returns 404 for missing session, missing membership or denied read permission', async () => {
    mockTeamAccess
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce({ code: 'P2025' });
    expect(await getIncidentProps(context)).toEqual({ notFound: true });
    expect(await getIncidentProps(context)).toEqual({ notFound: true });
    mockAllowed.mockReturnValueOnce(false);
    expect(await getIncidentProps(context)).toEqual({ notFound: true });
    expect(mockTranslations).not.toHaveBeenCalled();
  });

  it('propagates infrastructure errors rather than disguising them as missing membership', async () => {
    const failure = new Error('database unavailable');
    mockTeamAccess.mockRejectedValueOnce(failure);
    await expect(getIncidentProps(context)).rejects.toBe(failure);
  });

  it('preloads incident translations on task pages and defaults the module locale to English', async () => {
    await getTaskProps(context);
    expect(mockTranslations).toHaveBeenCalledWith(
      'en',
      expect.arrayContaining(['common', 'incident', 'rm'])
    );
    await getIncidentProps({ ...context, locale: undefined });
    expect(mockTranslations).toHaveBeenLastCalledWith('en', [
      'common',
      'incident',
    ]);
  });
});
