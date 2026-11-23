import type {
  IncidentClassification,
  IncidentSeverity,
  IncidentStatus,
  TaskWithIncidentReport,
} from 'types/incident';

export type IncidentListFilters = {
  statuses: IncidentStatus[];
  severities: IncidentSeverity[];
  classifications: IncidentClassification[];
};

export function filterIncidentTasks(
  tasks: TaskWithIncidentReport[],
  filters: IncidentListFilters
) {
  return tasks.filter((task) => {
    const report = task.properties.incident_report;
    return (
      (!filters.statuses.length || filters.statuses.includes(report.Status)) &&
      (!filters.severities.length ||
        filters.severities.includes(report.Severity)) &&
      (!filters.classifications.length ||
        filters.classifications.includes(report.Classification))
    );
  });
}
