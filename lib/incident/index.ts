import type { IncidentReportInterface } from 'types/incident';

export const steps = [
  'incidentDetails',
  'descriptionAndScope',
  'responseAndRemediation',
  'legalAndCrossBorder',
] as const;

export const incidentAuditFields = [
  'Status',
  'Classification',
  'AttackType',
  'Severity',
  'AssetName',
  'ReporterId',
  'DateOfDetection',
  'HandlingDate',
  'Description',
  'Scope',
  'RootCause',
  'CorrectiveActions',
  'PreventiveActions',
  'SuspectedUnlawfulAct',
  'UnlawfulActDescription',
  'CrossBorderImpact',
  'CrossBorderImpactDetails',
] as const satisfies readonly (keyof IncidentReportInterface)[];
