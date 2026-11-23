import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import type { PropsWithChildren } from 'react';
import type { ISO, Task, Team } from 'types';
import common from '@/locales/en/common.json';
import incident from '@/locales/en/incident.json';
import {
  incidentReportFixture as report,
  incidentTaskFixture as task,
} from '../../../helpers/incident';
import TeamNavigation from '@/components/shared/shell/TeamNavigation';
import GlobalSearch, {
  buildSearchIndex,
  getVisibleSearchModules,
} from '@/components/shared/shell/GlobalSearch';
import ActionRequiredBanner from '@/components/interfaces/TeamDashboard/ActionRequiredBanner';
import TaskFilters from '@/components/interfaces/Task/TaskFilters';
import { getOpenIncidentSummary } from '@/lib/incident/summary';
import { hasTaskModule } from '@/lib/tasks';
import frameworks from '@/lib/csc/frameworks';
import { incidentStatuses } from 'types/incident';

const mockPush = jest.fn();
const mockSelectedModules = jest.fn();
let mockTasks: Task[] = [];
let mockAllowed = true;
let mockISO: ISO[] = [];
let mockStatuses: Record<string, string> | undefined;
jest.mock('next/router', () => ({
  useRouter: () => ({ query: { slug: 'acme' }, push: mockPush }),
}));
jest.mock('hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: () => mockAllowed,
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('hooks/useTeamTasks', () => ({
  __esModule: true,
  default: () => ({ tasks: mockTasks }),
}));
jest.mock('hooks/useTeam', () => ({
  __esModule: true,
  default: () => ({ team: { id: 'team-1' } }),
}));
jest.mock('hooks/useIAP', () => ({
  __esModule: true,
  default: () => ({ teamCourses: [] }),
}));
jest.mock('hooks/fleets/useAssetModuleAccess', () => ({
  useAssetModuleAccess: () => ({ isReady: false }),
}));
jest.mock('hooks/fleets/distributors/useAuditorStats', () => ({
  useAuditorStats: () => ({ auditorStats: null }),
}));
jest.mock('hooks/useISO', () => ({
  __esModule: true,
  default: () => ({ ISO: mockISO }),
}));
jest.mock('hooks/useCscStatuses', () => ({
  __esModule: true,
  default: () => ({ statuses: mockStatuses }),
}));
jest.mock('lib/matomo/client', () => ({ trackSiteSearch: jest.fn() }));

const i18n = jest.requireActual('i18next').createInstance();
const team = { id: 'team-1', slug: 'acme' } as Team;
const mount = (element: React.ReactElement) =>
  render(element, {
    wrapper: ({ children }: PropsWithChildren) => (
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    ),
  });
beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { common, incident } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = jest.fn();
});
beforeEach(() => {
  jest.clearAllMocks();
  mockTasks = [task];
  mockAllowed = true;
  mockISO = [];
  mockStatuses = undefined;
});

describe('shared open incident counting', () => {
  it.each(incidentStatuses)(
    'uses incident status %s independently of task completion',
    (Status) => {
      const summary = getOpenIncidentSummary([
        {
          ...task,
          status: 'done',
          properties: {
            incident_report: { ...report, Status, Severity: 'critical' },
          },
        },
      ]);
      const open = !['resolved', 'completed'].includes(Status);
      expect(summary).toEqual({ count: open ? 1 : 0, hasCritical: open });
    }
  );
  it('ignores malformed, absent and deleted reports while preserving mixed counts', () => {
    expect(
      getOpenIncidentSummary([
        task,
        { ...task, properties: {} },
        {
          ...task,
          properties: {
            incident_report: { Status: 'active', Severity: 'critical' },
          },
        },
        { ...task, properties: { incident_audit_logs: [] } },
        {
          ...task,
          properties: {
            incident_report: {
              ...report,
              Status: 'completed',
              Severity: 'critical',
            },
          },
        },
      ])
    ).toEqual({ count: 1, hasCritical: false });
  });
});

describe('incident sidebar entry', () => {
  it('links to the module, marks its active route and counts only open valid incidents', () => {
    mockTasks = [
      { ...task, status: 'done' },
      {
        ...task,
        id: 2,
        properties: { incident_report: { ...report, Status: 'resolved' } },
      },
      { ...task, id: 3, properties: { incident_report: {} } },
    ];
    const view = mount(
      <TeamNavigation
        slug="acme"
        activePathname="/teams/acme/incident-management"
      />
    );
    const link = screen.getByRole('link', { name: /Incident Management/ });
    expect(link).toHaveAttribute('href', '/teams/acme/incident-management');
    expect(link).toHaveClass('bg-ub-blue-bg');
    expect(within(link).getByText('1')).toHaveClass('bg-orange-100');
    mockTasks = [];
    view.rerender(
      <TeamNavigation slug="acme" activePathname="/teams/acme/dashboard" />
    );
    expect(
      screen.getByRole('link', { name: 'Incident Management' })
    ).not.toHaveClass('bg-ub-blue-bg');
    expect(
      within(
        screen.getByRole('link', { name: 'Incident Management' })
      ).queryByText('0')
    ).not.toBeInTheDocument();
  });
  it('hides the entry when task reading is unavailable', () => {
    mockAllowed = false;
    mount(<TeamNavigation slug="acme" />);
    expect(
      screen.queryByRole('link', { name: /Incident Management/ })
    ).not.toBeInTheDocument();
  });
});

describe('incident dashboard banner', () => {
  it('shows the pluralized open count without requiring a compliance framework', () => {
    mockTasks = [task, { ...task, id: 2, status: 'done' }];
    mount(<ActionRequiredBanner tasks={mockTasks} slug="acme" team={team} />);
    expect(screen.getByRole('alert')).toHaveTextContent('2 open incidents');
    expect(screen.getByRole('alert')).toHaveClass('bg-amber-50');
    fireEvent.click(screen.getByRole('button', { name: /Review/ }));
    expect(mockPush).toHaveBeenCalledWith('/teams/acme/tasks');
  });
  it('escalates open critical incidents and ignores closed critical incidents', () => {
    const critical: Task = {
      ...task,
      properties: { incident_report: { ...report, Severity: 'critical' } },
    };
    const view = mount(
      <ActionRequiredBanner tasks={[critical]} slug="acme" team={team} />
    );
    expect(screen.getByRole('alert')).toHaveClass('bg-red-50');
    expect(screen.getByRole('alert')).toHaveTextContent('1 open incident');
    view.rerender(
      <ActionRequiredBanner
        tasks={[
          {
            ...critical,
            properties: {
              incident_report: {
                ...report,
                Severity: 'critical',
                Status: 'resolved',
              },
            },
          },
        ]}
        slug="acme"
        team={team}
      />
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('combines overdue tasks with incident counts', () => {
    mount(
      <ActionRequiredBanner
        tasks={[{ ...task, duedate: '2020-01-01' }]}
        slug="acme"
        team={team}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 overdue tasks · 1 open incident'
    );
  });
  it('keeps compliance scoring independent of critical incident escalation', () => {
    mockISO = ['mvsp'];
    mockStatuses = Object.fromEntries(
      frameworks.mvsp.controls.map(({ id }) => [id, 'well-defined'])
    );
    const critical: Task = {
      ...task,
      properties: { incident_report: { ...report, Severity: 'critical' } },
    };
    const view = mount(
      <ActionRequiredBanner tasks={[critical]} slug="acme" team={team} />
    );
    expect(screen.getByRole('alert')).toHaveClass('bg-red-50');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Compliance at');
    mockStatuses = Object.fromEntries(
      frameworks.mvsp.controls.map(({ id }) => [id, 'performed-informally'])
    );
    view.rerender(<ActionRequiredBanner tasks={[]} slug="acme" team={team} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Compliance at 25%');
  });
});

describe('incident global search and All Tasks filter', () => {
  it('indexes the specified incident fields and reference without indexing legal or remediation text', () => {
    const indexed: Task = {
      ...task,
      properties: {
        incident_report: {
          ...report,
          Description: 'Unusual access',
          Scope: 'Billing records',
          AssetName: 'Payments host',
          RootCause: 'Private investigation',
          UnlawfulActDescription: 'Legal note',
        },
      },
    };
    const index = buildSearchIndex(indexed);
    for (const text of [
      'INC-5',
      'Unusual access',
      'Billing records',
      'Payments host',
    ])
      expect(index).toContain(text);
    expect(index).not.toContain('Private investigation');
    expect(index).not.toContain('Legal note');
    expect(
      buildSearchIndex({
        ...task,
        properties: { incident_report: { Description: 'Malformed secret' } },
      })
    ).not.toContain('Malformed secret');
  });
  it('exposes incident quick navigation only with incident read access', () => {
    const props = { slug: 'acme', hasAssetModuleAccess: false };
    expect(
      getVisibleSearchModules({
        ...props,
        canAccess: (resource, actions) =>
          resource === 'incident' && actions.includes('read'),
      }).some(({ path }) => path === '/incident-management')
    ).toBe(true);
    expect(
      getVisibleSearchModules({ ...props, canAccess: () => false }).some(
        ({ path }) => path === '/incident-management'
      )
    ).toBe(false);
  });
  it('finds a task through the real command palette and displays its incident snippet and INC badge', async () => {
    mount(<GlobalSearch />);
    fireEvent.click(
      screen.getByRole('button', { name: common['search.placeholder'] })
    );
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'Customer portal' },
    });
    const option = await screen.findByRole('option', { name: /Incident name/ });
    expect(within(option).getByText('INC')).toBeInTheDocument();
    expect(option).toHaveTextContent(report.Description);
    fireEvent.click(option);
    expect(mockPush).toHaveBeenCalledWith('/teams/acme/tasks/5');
  });
  it('offers INC in the real module picker and identifies tasks with valid reports', async () => {
    mount(
      <TaskFilters
        selectedStatuses={[]}
        setSelectedStatuses={jest.fn()}
        selectedPriorities={[]}
        setSelectedPriorities={jest.fn()}
        selectedModules={[]}
        setSelectedModules={mockSelectedModules}
      />
    );
    fireEvent.click(
      screen.getByRole('button', { name: common['filter-by-module'] })
    );
    fireEvent.click(await screen.findByRole('option', { name: 'INC' }));
    expect(mockSelectedModules).toHaveBeenCalledWith(['incident_report']);
    expect(hasTaskModule(task.properties, 'incident_report')).toBe(true);
    expect(hasTaskModule({ incident_report: {} }, 'incident_report')).toBe(
      false
    );
  });
});
