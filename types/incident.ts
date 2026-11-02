import type { AuditLog } from './base';
import type { Task } from './dto';

export const incidentStatuses = [
  'pending',
  'start',
  'declared',
  'stable',
  'active',
  'resolved',
  'completed',
] as const;
export type IncidentStatus = (typeof incidentStatuses)[number];

export const OPEN_INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'pending',
  'start',
  'declared',
  'stable',
  'active',
];
export const CLOSED_INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'resolved',
  'completed',
];

export const incidentClassifications = [
  'general',
  'confidentiality',
  'integrity',
  'availability',
  'access_control',
  'vulnerabilities',
  'technical_failure',
  'theft_or_loss',
] as const;
export type IncidentClassification = (typeof incidentClassifications)[number];

export const incidentAttackTypes = [
  'denial_of_service',
  'unauthorised_access',
  'malware',
  'abuse',
  'others',
] as const;
export type IncidentAttackType = (typeof incidentAttackTypes)[number];

export const incidentSeverities = [
  'low',
  'medium',
  'high',
  'critical',
] as const;
export type IncidentSeverity = (typeof incidentSeverities)[number];

/** One flat report per task; the task supplies its name and INC reference. */
export type IncidentReportInterface = {
  Status: IncidentStatus;
  Classification: IncidentClassification;
  AttackType: IncidentAttackType;
  Severity: IncidentSeverity;
  AssetName?: string;
  /** User.id of a member of the task's team, not TeamMember.id. */
  ReporterId: string;
  /** Calendar date in YYYY-MM-DD format. */
  DateOfDetection: string;
  /** Optional calendar date on or after DateOfDetection. */
  HandlingDate?: string;
  Description: string;
  Scope: string;
  RootCause?: string;
  CorrectiveActions?: string;
  PreventiveActions?: string;
  SuspectedUnlawfulAct: boolean;
  UnlawfulActDescription?: string;
  CrossBorderImpact: boolean;
  CrossBorderImpactDetails?: string;
};

export type TaskIncidentProperties = {
  incident_report?: IncidentReportInterface;
  incident_audit_logs?: AuditLog[];
};

export type TaskWithIncidentReport = Omit<Task, 'properties'> & {
  properties: TaskIncidentProperties & {
    incident_report: IncidentReportInterface;
  };
};
