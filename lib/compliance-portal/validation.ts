import { z } from 'zod';

const plain = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !/[<>]/.test(v), 'Plain text only')
    .refine(
      (v) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v),
      'Invalid characters'
    );

export const portalSettingsSchema = z
  .object({
    showSubprocessors: z.boolean().optional(),
    showControlStatus: z.boolean().optional(),
    showPolicies: z.boolean().optional(),
    showPrivacy: z.boolean().optional(),
    contactEmail: z
      .union([z.string().trim().email().max(200), z.literal(''), z.null()])
      .optional(),
    introText: z.union([plain(500), z.null()]).optional(),
    frameworkKeys: z.array(z.string().max(60)).max(30).optional(),
  })
  .strict();

export const toggleSchema = z.object({ enabled: z.boolean() }).strict();

export const exclusionSchema = z
  .object({
    kind: z.enum(['SUBPROCESSOR', 'POLICY']),
    sourceId: z.string().trim().min(1).max(300),
  })
  .strict();

const optionalText = (max: number) =>
  z.union([plain(max), z.literal(''), z.null()]).optional();

export const frameworkAssuranceSchema = z
  .object({
    frameworkKey: z.string().min(1).max(60),
    status: z.enum(['CERTIFIED', 'AUDITED', 'SELF_ASSESSED', 'IN_PROGRESS']),
    body: optionalText(120),
    scope: optionalText(300),
    validUntil: z
      .union([z.string().datetime({ offset: true }), z.literal(''), z.null()])
      .optional(),
  })
  .strict();

export const frameworkKeySchema = z
  .object({ frameworkKey: z.string().min(1).max(60) })
  .strict();
