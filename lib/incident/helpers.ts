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

/** Calendar dates must not move to the previous day in the viewer's timezone. */
export const formatIncidentDate = (
  value: string | undefined,
  locale = 'en'
): string => {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return value;
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  };
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(date);
  }
};
