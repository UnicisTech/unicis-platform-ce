import type { Session } from 'next-auth';
import type { IncidentReportInterface } from 'types/incident';
import type { Task } from 'types';

export const incidentReportFixture: IncidentReportInterface = {
  Status: 'pending',
  Classification: 'confidentiality',
  AttackType: 'unauthorised_access',
  Severity: 'high',
  AssetName: 'Customer portal',
  ReporterId: 'user-1',
  DateOfDetection: '2026-01-15',
  Description: 'An account accessed customer records without authorization.',
  Scope: 'Customer portal records',
  SuspectedUnlawfulAct: false,
  CrossBorderImpact: false,
};

export const incidentActorFixture = {
  id: 'user-1',
  name: 'Test Reporter',
  email: 'reporter@example.com',
  image: null,
  roles: [],
} satisfies Session['user'];

export const incidentTaskFixture: Task = {
  id: 1,
  taskNumber: 5,
  teamId: 'team-1',
  authorId: 'user-1',
  title: 'Incident name',
  status: 'todo',
  priority: 'medium',
  kanbanOrder: 0,
  duedate: null,
  description: '',
  properties: { incident_report: incidentReportFixture },
  recurrenceScheduleId: null,
  recurrenceOccurrenceDate: null,
};
