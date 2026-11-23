import { z } from 'zod';

/**
 * Public DTO. Every object is `.strict()` so an unknown key fails validation
 * instead of leaking to the public page or JSON endpoint.
 */
export const portalMarkSchema = z.enum(['OK', 'NOT_OK', 'NA']);
export const portalAssuranceStatusSchema = z.enum([
  'CERTIFIED',
  'AUDITED',
  'SELF_ASSESSED',
  'IN_PROGRESS',
]);

export const portalViewSchema = z
  .object({
    team: z.object({ name: z.string() }).strict(),
    intro: z.string().max(500).optional(),
    contactEmail: z.string().optional(),
    generatedAt: z.string(),
    subprocessors: z
      .array(
        z
          .object({
            name: z.string(),
            country: z.string().optional(),
            records: z.array(
              z
                .object({
                  purpose: z.string(),
                  securityMeasureTypes: z.array(z.string()),
                })
                .strict()
            ),
            transfer: z
              .object({
                outsideEeaOrAdequate: z.boolean(),
                safeguard: z
                  .enum(['ADEQUACY', 'SCC', 'BCR', 'DEROGATION', 'OTHER'])
                  .optional(),
                tiaCompleted: z.boolean(),
              })
              .strict()
              .optional(),
          })
          .strict()
      )
      .optional(),
    controlStatus: z
      .array(
        z
          .object({
            frameworkKey: z.string(),
            frameworkName: z.string(),
            assurance: z
              .object({
                status: portalAssuranceStatusSchema,
                body: z.string().optional(),
                scope: z.string().optional(),
                validUntil: z.string().optional(),
                expired: z.boolean(),
                certificate: z
                  .object({
                    filename: z.string(),
                    size: z.number().int().nonnegative(),
                  })
                  .strict()
                  .optional(),
              })
              .strict()
              .optional(),
            totals: z
              .object({
                ok: z.number().int(),
                notOk: z.number().int(),
                notApplicable: z.number().int(),
              })
              .strict(),
            controls: z.array(
              z
                .object({
                  ref: z.string(),
                  title: z.string().optional(),
                  section: z.string().optional(),
                  mark: portalMarkSchema,
                })
                .strict()
            ),
          })
          .strict()
      )
      .optional(),
    privacy: z
      .object({
        dataCategories: z.array(z.string()),
        dataSubjects: z.array(z.string()),
        specialCategories: z.array(z.string()),
        retention: z.array(z.string()),
      })
      .strict()
      .optional(),
    policies: z
      .array(
        z
          .object({
            id: z.string(),
            title: z.string(),
            version: z.string(),
            publishedAt: z.string(),
            lastReviewed: z.string().optional(),
            nextReview: z.string().optional(),
            classification: z.string().optional(),
          })
          .strict()
      )
      .optional(),
  })
  .strict();

export type PortalView = z.infer<typeof portalViewSchema>;
export type PortalSubprocessor = NonNullable<
  PortalView['subprocessors']
>[number];
export type PortalFrameworkStatus = NonNullable<
  PortalView['controlStatus']
>[number];
export type PortalPrivacy = NonNullable<PortalView['privacy']>;
export type PortalAssurance = NonNullable<PortalFrameworkStatus['assurance']>;
export type PortalPolicy = NonNullable<PortalView['policies']>[number];

/** Validates and strips nothing: throws if the DTO carries a non-allowlisted key. */
export const assertPortalView = (view: unknown): PortalView =>
  portalViewSchema.parse(view);
