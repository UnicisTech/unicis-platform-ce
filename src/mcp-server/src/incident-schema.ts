import { z } from 'zod';

// The MCP package builds independently of Next.js. Contract tests compare these
// schemas with the platform's incident schemas to prevent validation drift.
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, 'Invalid calendar date');
const optionalText = (max: number) => z.string().trim().max(max).optional();
const fields = {
  Status: z.enum([
    'pending',
    'start',
    'declared',
    'stable',
    'active',
    'resolved',
    'completed',
  ]),
  Classification: z.enum([
    'general',
    'confidentiality',
    'integrity',
    'availability',
    'access_control',
    'vulnerabilities',
    'technical_failure',
    'theft_or_loss',
  ]),
  AttackType: z.enum([
    'denial_of_service',
    'unauthorised_access',
    'malware',
    'abuse',
    'others',
  ]),
  Severity: z.enum(['low', 'medium', 'high', 'critical']),
  AssetName: optionalText(200),
  ReporterId: z.string().trim().min(1),
  DateOfDetection: calendarDate,
  HandlingDate: z.union([calendarDate, z.literal('')]).optional(),
  Description: z.string().trim().min(1).max(2000),
  Scope: z.string().trim().min(1).max(2000),
  RootCause: optionalText(2000),
  CorrectiveActions: optionalText(2000),
  PreventiveActions: optionalText(2000),
  SuspectedUnlawfulAct: z.boolean(),
  UnlawfulActDescription: optionalText(2000),
  CrossBorderImpact: z.boolean(),
  CrossBorderImpactDetails: optionalText(2000),
};

const reportObjectSchema = z.object(fields).strict();
type Report = z.infer<typeof reportObjectSchema>;
const validate = (report: Report, context: z.RefinementCtx) => {
  if (report.HandlingDate && report.HandlingDate < report.DateOfDetection)
    context.addIssue({
      code: 'custom',
      path: ['HandlingDate'],
      message: 'Handling date cannot be before detection',
    });
  if (report.SuspectedUnlawfulAct && !report.UnlawfulActDescription)
    context.addIssue({
      code: 'custom',
      path: ['UnlawfulActDescription'],
      message: 'Describe the suspected unlawful act',
    });
  if (report.CrossBorderImpact && !report.CrossBorderImpactDetails)
    context.addIssue({
      code: 'custom',
      path: ['CrossBorderImpactDetails'],
      message: 'Provide cross-border impact details',
    });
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
const normalize = (report: Report) => {
  const normalized = { ...report };
  for (const field of optionalFields)
    if (!normalized[field]) delete normalized[field];
  return normalized;
};

export const incidentReportSchema = reportObjectSchema
  .superRefine(validate)
  .transform(normalize);
export const incidentReportWriteSchema = z
  .object({
    ...fields,
    SuspectedUnlawfulAct: z.boolean().default(false),
    CrossBorderImpact: z.boolean().default(false),
  })
  .strict()
  .superRefine((report, context) => {
    validate(report, context);
    if (report.DateOfDetection > new Date().toISOString().slice(0, 10))
      context.addIssue({
        code: 'custom',
        path: ['DateOfDetection'],
        message: 'Detection date cannot be in the future (UTC)',
      });
  })
  .transform(normalize);

export type IncidentReport = z.output<typeof incidentReportSchema>;

// Validate supplied fields without inserting boolean defaults or discarding
// empty optional strings. Cross-field rules run against the merged REST state.
export const incidentReportPatchSchema = z
  .object(fields)
  .partial()
  .strict()
  .transform(
    (changes) =>
      Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined)
      ) as Partial<IncidentReport>
  );
export type IncidentReportChanges = z.output<typeof incidentReportPatchSchema>;
