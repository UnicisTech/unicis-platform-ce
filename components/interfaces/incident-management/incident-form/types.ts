import type { IncidentReportInterface } from 'types/incident';

type IncidentSelectField =
  | 'Status'
  | 'Classification'
  | 'AttackType'
  | 'Severity';

export type IncidentReportFormValues = Omit<
  Required<IncidentReportInterface>,
  IncidentSelectField
> & {
  [Field in IncidentSelectField]: IncidentReportInterface[Field] | '';
};

export type IncidentField = keyof IncidentReportFormValues;
export type IncidentTextFieldName = Exclude<
  IncidentField,
  | IncidentSelectField
  | 'ReporterId'
  | 'SuspectedUnlawfulAct'
  | 'CrossBorderImpact'
>;

export const incidentStepFields: IncidentField[][] = [
  [
    'Status',
    'Classification',
    'AttackType',
    'Severity',
    'AssetName',
    'ReporterId',
    'DateOfDetection',
    'HandlingDate',
  ],
  ['Description', 'Scope', 'RootCause'],
  ['CorrectiveActions', 'PreventiveActions'],
  [
    'SuspectedUnlawfulAct',
    'UnlawfulActDescription',
    'CrossBorderImpact',
    'CrossBorderImpactDetails',
  ],
];

export const getIncidentFormDefaults = (
  report?: IncidentReportInterface
): IncidentReportFormValues => ({
  Status: report?.Status ?? '',
  Classification: report?.Classification ?? '',
  AttackType: report?.AttackType ?? '',
  Severity: report?.Severity ?? '',
  AssetName: report?.AssetName ?? '',
  ReporterId: report?.ReporterId ?? '',
  DateOfDetection: report?.DateOfDetection ?? '',
  HandlingDate: report?.HandlingDate ?? '',
  Description: report?.Description ?? '',
  Scope: report?.Scope ?? '',
  RootCause: report?.RootCause ?? '',
  CorrectiveActions: report?.CorrectiveActions ?? '',
  PreventiveActions: report?.PreventiveActions ?? '',
  SuspectedUnlawfulAct: report?.SuspectedUnlawfulAct ?? false,
  UnlawfulActDescription: report?.UnlawfulActDescription ?? '',
  CrossBorderImpact: report?.CrossBorderImpact ?? false,
  CrossBorderImpactDetails: report?.CrossBorderImpactDetails ?? '',
});
