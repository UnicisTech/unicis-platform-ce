import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import IncidentStatistics from '@/components/interfaces/TeamDashboard/IncidentStatistics';

let mockAllowed = true;
jest.mock('hooks/useCanAccess', () => ({
  __esModule: true,
  default: () => ({
    canAccess: (resource: string) => resource === 'incident' && mockAllowed,
  }),
}));
jest.mock('next-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key.replace(/^.*:/, ''),
  }),
}));

const report = (Status: string, Severity: string) => ({
  Status,
  Severity,
  Classification: 'general',
  AttackType: 'others',
  ReporterId: 'u1',
  DateOfDetection: '2026-01-01',
  Description: 'd',
  Scope: 's',
  SuspectedUnlawfulAct: false,
  CrossBorderImpact: false,
});
const task = (n: number, incident?: ReturnType<typeof report>) =>
  ({
    id: n,
    taskNumber: n,
    title: `t${n}`,
    properties: incident ? { incident_report: incident } : {},
  }) as never;

beforeEach(() => {
  mockAllowed = true;
});

describe('IncidentStatistics', () => {
  it('counts open, critical, high and closed incidents', () => {
    render(
      <IncidentStatistics
        slug="acme"
        tasks={[
          task(1, report('active', 'critical')),
          task(2, report('pending', 'high')),
          task(3, report('resolved', 'critical')),
          task(4),
        ]}
      />
    );
    const tile = (label: string) =>
      screen.getByText(label).previousElementSibling?.textContent;
    expect(tile('dashboard.open-incidents')).toBe('2');
    expect(tile('dashboard.critical')).toBe('1'); // resolved ones are excluded
    expect(tile('dashboard.high')).toBe('1');
    expect(tile('dashboard.closed')).toBe('1');
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/teams/acme/incident-management'
    );
  });

  it('renders nothing without incidents', () => {
    const { container } = render(
      <IncidentStatistics slug="acme" tasks={[task(1)]} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the plan or role has no incident access', () => {
    mockAllowed = false;
    const { container } = render(
      <IncidentStatistics
        slug="acme"
        tasks={[task(1, report('active', 'high'))]}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
