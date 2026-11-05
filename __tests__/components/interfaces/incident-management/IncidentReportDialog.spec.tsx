import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import type { PropsWithChildren } from 'react';
import IncidentReportDialog, {
  type IncidentReportDialogProps,
} from '@/components/interfaces/incident-management/incident-form/IncidentReportDialog';
import {
  incidentReportFixture,
  incidentTaskFixture,
} from '../../../helpers/incident';
import common from '@/locales/en/common.json';
import incident from '@/locales/en/incident.json';
import { incidentAuditFields, steps } from '@/lib/incident';
import {
  incidentStatuses,
  incidentClassifications,
  incidentAttackTypes,
  incidentSeverities,
} from 'types/incident';

const mockClose = jest.fn();
const mockRefresh = jest.fn();
const mockMemberRefresh = jest.fn();
const mockMutate = jest.fn();
const mockSuccess = jest.fn();
const mockToastError = jest.fn();
const mockFetch = jest.fn();
let mockSlug: string | undefined = 'test-team';
let mockCanWrite = true;
let mockMembers: {
  members?: { user: { id: string; name: string; email: string } }[];
  isLoading: boolean;
  isError?: Error;
};

jest.mock('next/router', () => ({
  useRouter: () => ({ query: { slug: mockSlug } }),
}));
jest.mock('hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: () => mockCanWrite,
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('hooks/useTeamMembers', () => ({
  __esModule: true,
  default: () => ({ ...mockMembers, mutateTeamMembers: mockMemberRefresh }),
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
const newTask = {
  ...incidentTaskFixture,
  properties: {},
  title: 'Portal incident task',
};
const props: IncidentReportDialogProps = {
  open: true,
  onOpenChange: mockClose,
  mutateTasks: mockRefresh,
};
const response = (
  status = 200,
  payload: unknown = { data: { task: incidentTaskFixture }, error: null }
) => ({ ok: status >= 200 && status < 300, status, json: async () => payload });
const originalFetch = global.fetch;
const originalResizeObserver = global.ResizeObserver;
const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

function renderDialog(overrides: Partial<IncidentReportDialogProps> = {}) {
  return render(<IncidentReportDialog {...props} {...overrides} />, {
    wrapper: ({ children }: PropsWithChildren) => (
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    ),
  });
}

async function clickAction(name: string) {
  const button = screen.getByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

async function next(heading: string) {
  await clickAction('Next');
  await screen.findByRole('heading', { name: heading });
}

async function select(label: string, option: string) {
  const trigger = screen.getByRole('combobox', {
    name: new RegExp(`^${label}\\s*\\*?$`),
  });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const item = await screen.findByRole('option', { name: option });
  fireEvent.keyDown(item, { key: 'Enter' });
  await waitFor(() =>
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  );
  expect(trigger).toHaveTextContent(option);
}

function input(label: string) {
  return screen.getByLabelText(new RegExp(`^${label}\\s*\\*?$`));
}

async function fillDetails() {
  await select('Status', 'Pending');
  await select('Classification', 'Confidentiality');
  await select('Attack type', 'Unauthorised access');
  await select('Severity', 'High');
  await select('Reporter', 'Test Reporter');
  fireEvent.change(input('Date of detection'), {
    target: { value: '2026-01-15' },
  });
}

async function jumpToLegal() {
  fireEvent.click(screen.getByRole('button', { name: 'Legal & Cross-Border' }));
  await screen.findByRole('heading', {
    name: 'Legal & Cross-Border',
  });
}

describe('incident report dialog', () => {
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
    HTMLElement.prototype.scrollIntoView = jest.fn();
    global.fetch = mockFetch;
  });
  afterAll(() => {
    global.fetch = originalFetch;
    global.ResizeObserver = originalResizeObserver;
    HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockSlug = 'test-team';
    mockCanWrite = true;
    mockMembers = {
      members: [
        {
          user: {
            id: 'user-1',
            name: 'Test Reporter',
            email: 'reporter@example.com',
          },
        },
      ],
      isLoading: false,
    };
    mockFetch.mockReset().mockResolvedValue(response());
    mockMutate.mockReset().mockResolvedValue(undefined);
    mockRefresh.mockReset().mockResolvedValue(undefined);
    mockMemberRefresh.mockReset().mockResolvedValue(undefined);
  });

  it('provides English labels for every report field, step and enum value', () => {
    for (const field of incidentAuditFields)
      expect(i18n.exists(`incident:fields.${field}`)).toBe(true);
    for (const step of steps)
      expect(i18n.exists(`incident:steps.${step}`)).toBe(true);
    for (const [group, values] of [
      ['status', incidentStatuses],
      ['classification', incidentClassifications],
      ['attack-type', incidentAttackTypes],
      ['severity', incidentSeverities],
    ] as const) {
      for (const value of values)
        expect(i18n.exists(`incident:${group}.${value}`)).toBe(true);
    }
  });

  it('uses the real searchable TaskPicker, excludes reported tasks and validates selection', async () => {
    renderDialog({
      tasks: [
        newTask,
        {
          ...incidentTaskFixture,
          id: 2,
          taskNumber: 6,
          title: 'Existing report',
        },
      ],
    });
    await clickAction('Next');
    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent('Please select a task');
    const picker = screen.getByRole('combobox', { name: /^Task/ });
    expect(picker).toHaveAttribute('aria-invalid', 'true');
    expect(document.activeElement).toBe(picker);
    fireEvent.click(picker);
    expect(
      await screen.findByRole('option', { name: /Portal incident task/ })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: /Existing report/ })
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search tasks…'), {
      target: { value: 'Portal' },
    });
    fireEvent.click(
      screen.getByRole('option', { name: /Portal incident task/ })
    );
    await next('Incident Details');
    expect(
      screen.getByText('INC-5 · Portal incident task')
    ).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('creates a report across all four steps with normalized latest values and refreshes both caches', async () => {
    const complete = jest.fn();
    renderDialog({ selectedTask: newTask, completeCallback: complete });
    await fillDetails();
    await next('Description & Scope');
    fireEvent.change(input('Description'), {
      target: { value: '  Original description  ' },
    });
    fireEvent.change(input('Scope'), {
      target: { value: '  Customer portal  ' },
    });
    await next('Response & Remediation');
    fireEvent.change(input('Corrective actions'), {
      target: { value: 'Contained access' },
    });
    await next('Legal & Cross-Border');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Response & Remediation' });
    expect(input('Corrective actions')).toHaveValue('Contained access');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Description & Scope' });
    expect(input('Description')).toHaveValue('  Original description  ');
    fireEvent.change(input('Description'), {
      target: { value: '  Latest description  ' },
    });
    await next('Response & Remediation');
    await next('Legal & Cross-Border');
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/teams/test-team/tasks/5/incident');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      nextReport: {
        Status: 'pending',
        Classification: 'confidentiality',
        AttackType: 'unauthorised_access',
        Severity: 'high',
        ReporterId: 'user-1',
        DateOfDetection: '2026-01-15',
        Description: 'Latest description',
        Scope: 'Customer portal',
        CorrectiveActions: 'Contained access',
        SuspectedUnlawfulAct: false,
        CrossBorderImpact: false,
      },
    });
    expect(mockMutate).toHaveBeenCalledWith('/api/teams/test-team/tasks');
    expect(mockMutate).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5?includeComments=false'
    );
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(mockSuccess).toHaveBeenCalledWith('Incident report created');
  });

  it('populates an existing report, skips the picker and sends no client previous state', async () => {
    renderDialog({ selectedTask: incidentTaskFixture });
    expect(
      screen.getByRole('dialog', { name: 'Edit incident report' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /^Task/ })
    ).not.toBeInTheDocument();
    expect(input('Asset name')).toHaveValue('Customer portal');
    await select('Severity', 'Critical');
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() =>
      expect(mockSuccess).toHaveBeenCalledWith('Incident report updated')
    );
    expect(mockFetch.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      changes: { Severity: 'critical' },
    });
  });

  it('clears an optional field without resending unchanged report fields', async () => {
    renderDialog({ selectedTask: incidentTaskFixture });
    fireEvent.change(input('Asset name'), { target: { value: '' } });
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockFetch.mock.calls[0][1].method).toBe('PATCH');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      changes: { AssetName: '' },
    });
  });

  it('sends an empty patch for an unchanged report', async () => {
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      changes: {},
    });
  });

  it('blocks invalid progression with associated, announced errors and valid date bounds', async () => {
    renderDialog({ selectedTask: newTask });
    await clickAction('Next');
    await screen.findByText('Please select a status');
    const status = screen.getByRole('combobox', { name: /^Status/ });
    expect(status).toHaveAttribute('aria-invalid', 'true');
    const descriptions =
      status.getAttribute('aria-describedby')?.split(' ') ?? [];
    for (const id of descriptions)
      expect(document.getElementById(id)).toBeInTheDocument();
    expect(
      document.getElementById(descriptions[descriptions.length - 1])
    ).toHaveAttribute('role', 'alert');
    expect(
      screen.getByRole('button', { name: 'Legal & Cross-Border' })
    ).toBeDisabled();
    await fillDetails();
    fireEvent.change(input('Date of detection'), {
      target: { value: '9999-01-01' },
    });
    await clickAction('Next');
    await screen.findByText('Detection date cannot be later than today in UTC');
    fireEvent.change(input('Date of detection'), {
      target: { value: '2026-01-15' },
    });
    fireEvent.change(input('Handling date'), {
      target: { value: '2026-01-14' },
    });
    await clickAction('Next');
    await screen.findByText(
      'Handling date cannot be before the date of detection'
    );
    expect(input('Handling date')).toHaveAttribute('min', '2026-01-15');
    expect(input('Date of detection')).toHaveAttribute(
      'max',
      new Date().toISOString().slice(0, 10)
    );
    fireEvent.change(input('Handling date'), {
      target: { value: '9999-01-01' },
    });
    fireEvent.change(input('Asset name'), {
      target: { value: 'x'.repeat(201) },
    });
    await screen.findByText('Use no more than 200 characters');
    fireEvent.change(input('Asset name'), { target: { value: 'Portal' } });
    await next('Description & Scope');
    fireEvent.change(input('Description'), { target: { value: '   ' } });
    fireEvent.change(input('Scope'), { target: { value: 'Scope' } });
    await clickAction('Next');
    await screen.findByText('Please describe the incident');
    fireEvent.change(input('Description'), {
      target: { value: 'x'.repeat(2001) },
    });
    await screen.findByText('Use no more than 2000 characters');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('enforces conditional details and retains their text when unchecked', async () => {
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Suspected unlawful act' })
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Cross-border impact' })
    );
    await clickAction('Save');
    await screen.findByText('Please describe the suspected unlawful act');
    expect(
      screen.getByText('Please provide cross-border impact details')
    ).toHaveAttribute('role', 'alert');
    expect(
      screen.getByRole('group', { name: 'Legal considerations' })
    ).toBeInTheDocument();
    fireEvent.change(input('Describe the suspected unlawful act'), {
      target: { value: 'Investigation details' },
    });
    fireEvent.change(input('Cross-border impact details'), {
      target: { value: 'Two jurisdictions' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Suspected unlawful act' })
    );
    await waitFor(() =>
      expect(
        screen.queryByLabelText(/^Describe the suspected unlawful act/)
      ).not.toBeInTheDocument()
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Suspected unlawful act' })
    );
    expect(input('Describe the suspected unlawful act')).toHaveValue(
      'Investigation details'
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Suspected unlawful act' })
    );
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).changes).toMatchObject({
      UnlawfulActDescription: 'Investigation details',
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two jurisdictions',
    });
  });

  it('validates the complete report before saving, including unvisited steps in edit mode', async () => {
    renderDialog({
      selectedTask: incidentTaskFixture,
      prevReport: { ...incidentReportFixture, Description: '' },
    });
    await jumpToLegal();
    await clickAction('Save');
    await screen.findByRole('heading', {
      name: 'Description & Scope',
    });
    expect(
      screen.getByText('Please describe the incident')
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(input('Description'));
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns server field errors to their step and preserves the draft for retry', async () => {
    mockFetch.mockResolvedValueOnce(
      response(400, {
        error: {
          issues: [
            {
              path: ['changes', 'ReporterId'],
              message: 'Reporter must be a member of this team',
            },
          ],
        },
      })
    );
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    await clickAction('Save');
    await screen.findByRole('heading', {
      name: 'Incident Details',
    });
    expect(
      await screen.findByText(
        'Select a current member of this team as the reporter'
      )
    ).toHaveAttribute('role', 'alert');
    expect(input('Asset name')).toHaveValue('Customer portal');
    expect(mockMemberRefresh).toHaveBeenCalledTimes(1);
    expect(mockClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole('combobox', { name: /^Reporter/ })
    );
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, 'Your session has expired. Sign in again before saving.'],
    [403, common.errors.forbiddenResource],
    [
      404,
      'This task is no longer available. Your changes have not been saved.',
    ],
    [500, common.errors.requestFailed],
  ])('keeps the form open on HTTP %s', async (status, message) => {
    mockFetch.mockResolvedValueOnce(
      response(status, { error: { message: 'Server message' } })
    );
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    await clickAction('Save');
    await screen.findByText(message);
    expect(mockClose).not.toHaveBeenCalled();
    expect(mockMutate).not.toHaveBeenCalled();
    expect(mockSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it.each(['network', 'malformed-json'])(
    'preserves edits after %s errors',
    async (kind) => {
      if (kind === 'network')
        mockFetch.mockRejectedValueOnce(new Error('offline'));
      else
        mockFetch.mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => {
            throw new Error('bad JSON');
          },
        });
      renderDialog({ selectedTask: incidentTaskFixture });
      await jumpToLegal();
      await clickAction('Save');
      await screen.findByText(common.errors.requestFailed);
      expect(mockClose).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Incident Details' }));
      await screen.findByRole('heading', {
        name: 'Incident Details',
      });
      expect(input('Asset name')).toHaveValue('Customer portal');
    }
  );

  it('prevents duplicate submissions and dismissal while a save is pending', async () => {
    let resolveSave!: (value: ReturnType<typeof response>) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    for (const button of screen.getAllByRole('button', {
      name: 'Close',
    }))
      expect(button).toBeDisabled();
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(mockClose).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await act(async () => resolveSave(response()));
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
  });

  it('treats cache failure after commit as a saved report instead of a failed write', async () => {
    mockRefresh.mockRejectedValueOnce(new Error('cache unavailable'));
    renderDialog({ selectedTask: incidentTaskFixture });
    await jumpToLegal();
    await clickAction('Save');
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(false));
    expect(mockSuccess).toHaveBeenCalledWith('Incident report updated');
    expect(mockToastError).toHaveBeenCalledWith(
      'The report was saved, but the view could not be refreshed. Reload the page.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('preserves drafts on parent revalidation and resets them on reopen', async () => {
    const view = renderDialog({ selectedTask: incidentTaskFixture });
    fireEvent.change(input('Asset name'), { target: { value: 'Draft asset' } });
    view.rerender(
      <IncidentReportDialog
        {...props}
        selectedTask={{ ...incidentTaskFixture }}
        prevReport={{
          ...incidentReportFixture,
          AssetName: 'Background refresh',
        }}
      />
    );
    expect(input('Asset name')).toHaveValue('Draft asset');
    view.rerender(
      <IncidentReportDialog
        {...props}
        selectedTask={incidentTaskFixture}
        open={false}
      />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    view.rerender(
      <IncidentReportDialog {...props} selectedTask={incidentTaskFixture} />
    );
    expect(input('Asset name')).toHaveValue('Customer portal');
  });

  it('blocks writes for auditors and when reporters cannot be loaded', async () => {
    mockCanWrite = false;
    const view = renderDialog({ selectedTask: incidentTaskFixture });
    expect(
      screen.getByText(common.errors.forbiddenResource)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    expect(mockFetch).not.toHaveBeenCalled();
    mockCanWrite = true;
    mockMembers = { members: undefined, isLoading: true };
    view.rerender(
      <IncidentReportDialog {...props} selectedTask={incidentTaskFixture} />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading team access and reporters'
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    mockMembers = {
      members: undefined,
      isLoading: false,
      isError: new Error('offline'),
    };
    view.rerender(
      <IncidentReportDialog {...props} selectedTask={incidentTaskFixture} />
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Retry loading reporters' })
    );
    expect(mockMemberRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('requires replacing a former reporter while keeping the report visible', async () => {
    renderDialog({
      selectedTask: incidentTaskFixture,
      prevReport: { ...incidentReportFixture, ReporterId: 'former-member' },
    });
    expect(
      screen.getByRole('combobox', { name: /^Reporter/ })
    ).toHaveTextContent('Reporter is no longer a team member');
    await clickAction('Next');
    await screen.findByText(
      'Select a current member of this team as the reporter'
    );
    expect(mockFetch).not.toHaveBeenCalled();
    await select('Reporter', 'Test Reporter');
    await next('Description & Scope');
  });

  it('does not render without a team route or when closed', () => {
    mockSlug = undefined;
    const view = renderDialog();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    mockSlug = 'test-team';
    view.rerender(<IncidentReportDialog {...props} open={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
