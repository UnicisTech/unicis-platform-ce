import {
  filterIncidentTasks,
  type IncidentListFilters,
} from '@/lib/incident/list';
import type {
  IncidentReportInterface,
  TaskWithIncidentReport,
} from 'types/incident';
import {
  incidentReportFixture as report,
  incidentTaskFixture as task,
} from '../helpers/incident';

const filters: IncidentListFilters = {
  statuses: [],
  severities: [],
  classifications: [],
};
const item = (
  id: number,
  title: string,
  changes: Partial<IncidentReportInterface>
): TaskWithIncidentReport => ({
  ...task,
  id,
  taskNumber: id,
  title,
  properties: { incident_report: { ...report, ...changes } },
});
const tasks = [
  item(2, 'Incident 10', { Severity: 'high', DateOfDetection: '2026-01-15' }),
  item(12, 'Incident 2', {
    Severity: 'critical',
    Status: 'active',
    AssetName: 'Database',
    DateOfDetection: '2026-02-01',
  }),
  item(3, 'Minor issue', {
    Severity: 'low',
    Status: 'resolved',
    Classification: 'general',
    DateOfDetection: '2026-01-01',
  }),
  item(4, 'Alpha', {
    Severity: 'medium',
    Classification: 'general',
    DateOfDetection: '2026-01-20',
  }),
];

it('combines different filters with AND and selections within a filter with OR', () => {
  const selected = filterIncidentTasks(tasks, {
    ...filters,
    statuses: ['pending', 'active'],
    severities: ['critical', 'high'],
    classifications: ['confidentiality'],
  });
  expect(selected.map((task) => task.taskNumber)).toEqual([2, 12]);
  expect(
    filterIncidentTasks(tasks, {
      ...filters,
      severities: ['critical'],
      classifications: ['general'],
    })
  ).toEqual([]);
});

it('retains input order and does not mutate the source array', () => {
  expect(
    filterIncidentTasks(tasks, filters).map((task) => task.taskNumber)
  ).toEqual([2, 12, 3, 4]);
  expect(
    filterIncidentTasks(tasks, { ...filters, severities: ['critical'] }).map(
      (task) => task.taskNumber
    )
  ).toEqual([12]);
  expect(tasks.map((task) => task.taskNumber)).toEqual([2, 12, 3, 4]);
});

it.each<[Partial<IncidentListFilters>, number[]]>([
  [{ statuses: ['resolved'] }, [3]],
  [{ severities: ['low', 'medium'] }, [3, 4]],
  [{ classifications: ['general'] }, [3, 4]],
])('filters incident records with %j', (selected, expected) => {
  const result = filterIncidentTasks(tasks, {
    statuses: [...(selected.statuses ?? [])],
    severities: [...(selected.severities ?? [])],
    classifications: [...(selected.classifications ?? [])],
  });
  expect(result.map((task) => task.taskNumber)).toEqual(expected);
});
