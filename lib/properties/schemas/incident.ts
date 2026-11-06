import { z, type RefinementCtx } from 'zod';
import {
  incidentAttackTypes,
  incidentClassifications,
  incidentSeverities,
  incidentStatuses,
  type IncidentReportInterface,
} from 'types/incident';
import { getIncidentToday } from '@/lib/incident/helpers';

const requiredText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date in YYYY-MM-DD format')
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    },
    {
      message: 'Invalid calendar date',
      params: { incidentValidation: 'calendar-date' },
    }
  );

const incidentFields = {
  Status: z.enum(incidentStatuses),
  Classification: z.enum(incidentClassifications),
  AttackType: z.enum(incidentAttackTypes),
  Severity: z.enum(incidentSeverities),
  AssetName: optionalText(200),
  ReporterId: z.string().trim().min(1),
  DateOfDetection: calendarDateSchema,
  HandlingDate: z.union([calendarDateSchema, z.literal('')]).optional(),
  Description: requiredText(2000),
  Scope: requiredText(2000),
  RootCause: optionalText(2000),
  CorrectiveActions: optionalText(2000),
  PreventiveActions: optionalText(2000),
  SuspectedUnlawfulAct: z.boolean(),
  UnlawfulActDescription: optionalText(2000),
  CrossBorderImpact: z.boolean(),
  CrossBorderImpactDetails: optionalText(2000),
};

const validateReport = (
  report: IncidentReportInterface,
  context: RefinementCtx
) => {
  if (report.HandlingDate && report.HandlingDate < report.DateOfDetection) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['HandlingDate'],
      params: { incidentValidation: 'handling-date-order' },
      message: 'Handling date cannot be before the date of detection',
    });
  }
  if (report.SuspectedUnlawfulAct && !report.UnlawfulActDescription) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['UnlawfulActDescription'],
      message: 'Describe the suspected unlawful act',
    });
  }
  if (report.CrossBorderImpact && !report.CrossBorderImpactDetails) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CrossBorderImpactDetails'],
      message: 'Provide cross-border impact details',
    });
  }
};

const optionalFields = [
  'AssetName',
  'HandlingDate',
  'RootCause',
  'CorrectiveActions',
  'PreventiveActions',
  'UnlawfulActDescription',
  'CrossBorderImpactDetails',
] as const;

const normalizeReport = (report: IncidentReportInterface) => {
  const normalized = { ...report };
  for (const field of optionalFields) {
    if (!normalized[field]) delete normalized[field];
  }
  return normalized;
};

// Stored reports stay readable regardless of the current date or membership.
export const incidentReportSchema = z
  .object(incidentFields)
  .strict()
  .superRefine(validateReport)
  .transform(normalizeReport);

export const incidentReportWriteSchema = z
  .object({
    ...incidentFields,
    SuspectedUnlawfulAct: z.boolean().default(false),
    CrossBorderImpact: z.boolean().default(false),
  })
  .strict()
  .superRefine((report, context) => {
    validateReport(report, context);
    if (report.DateOfDetection > getIncidentToday()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DateOfDetection'],
        params: { incidentValidation: 'future-date' },
        message: 'Date of detection cannot be in the future (UTC)',
      });
    }
  })
  .transform(normalizeReport);

// No defaults or empty-field normalization here: omitted fields stay unchanged,
// while an explicit empty optional string clears that field after merging.
export const incidentReportPatchSchema = z
  .object(incidentFields)
  .partial()
  .strict()
  .transform(
    (changes) =>
      Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined)
      ) as Partial<IncidentReportInterface>
  );
