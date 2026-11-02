import {
  OPEN_INCIDENT_STATUSES,
  type IncidentSeverity,
  type IncidentStatus,
} from 'types/incident';

export const isOpenIncidentStatus = (status: IncidentStatus): boolean =>
  OPEN_INCIDENT_STATUSES.includes(status);

export const incidentSeverityOrder: Record<IncidentSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

/** The write API and future form use the same UTC calendar-day boundary. */
export const getIncidentToday = (): string =>
  new Date().toISOString().slice(0, 10);
