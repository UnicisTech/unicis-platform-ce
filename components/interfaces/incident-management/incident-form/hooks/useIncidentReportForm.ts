import { useCallback } from 'react';
import { useTranslation } from 'next-i18next';
import { useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import type { ZodIssue } from 'zod';
import type { IncidentReportInterface } from 'types/incident';
import { incidentReportWriteSchema } from '@/lib/properties/schemas/incident';
import { incidentAuditFields } from '@/lib/incident';
import {
  getIncidentFormDefaults,
  type IncidentReportFormValues,
} from '../types';

export default function useIncidentReportForm(
  report: IncidentReportInterface | undefined,
  reporterIds: readonly string[] | undefined
) {
  const { t } = useTranslation(['common', 'incident']);

  const translateIssue = useCallback(
    (issue: ZodIssue) => {
      const field = issue.path[0];
      const requiredKeys: Record<string, string> = {
        Status: 'status-required',
        Classification: 'classification-required',
        AttackType: 'attack-type-required',
        Severity: 'severity-required',
        ReporterId: 'reporter-required',
        DateOfDetection: 'date-of-detection-required',
        Description: 'description-required',
        Scope: 'scope-required',
        UnlawfulActDescription: 'unlawful-act-description-required',
        CrossBorderImpactDetails: 'cross-border-details-required',
      };
      if (issue.code === 'too_big') {
        return t('incident:validation.max-length', {
          count: Number(issue.maximum),
        });
      }
      if (field === 'DateOfDetection') {
        if (
          issue.code === 'custom' &&
          issue.params?.incidentValidation === 'future-date'
        )
          return t('incident:validation.date-cannot-be-future');
        return t('incident:validation.date-invalid');
      }
      if (field === 'HandlingDate') {
        return t(
          issue.code === 'custom' &&
            issue.params?.incidentValidation === 'handling-date-order'
            ? 'incident:validation.handling-date-invalid'
            : 'incident:validation.date-invalid'
        );
      }
      if (typeof field === 'string' && requiredKeys[field]) {
        return t(`incident:validation.${requiredKeys[field]}`);
      }
      return t('incident:validation.invalid-value');
    },
    [t]
  );

  const resolver = useCallback<Resolver<IncidentReportFormValues>>(
    (values) => {
      const result = incidentReportWriteSchema.safeParse(values);
      const errors: FieldErrors<IncidentReportFormValues> = {};
      if (!result.success) {
        for (const issue of result.error.issues) {
          const field = incidentAuditFields.find(
            (name) => name === issue.path[0]
          );
          if (field && !errors[field]) {
            const message =
              field === 'DateOfDetection' && !values.DateOfDetection
                ? t('incident:validation.date-of-detection-required')
                : translateIssue(issue);
            errors[field] = { type: issue.code, message };
          }
        }
      }
      if (
        reporterIds &&
        values.ReporterId &&
        !reporterIds.includes(values.ReporterId)
      ) {
        errors.ReporterId = {
          type: 'validate',
          message: t('incident:validation.reporter-invalid'),
        };
      }
      return Object.keys(errors).length > 0
        ? { values: {}, errors }
        : { values, errors: {} };
    },
    [reporterIds, t, translateIssue]
  );

  return useForm<IncidentReportFormValues>({
    defaultValues: getIncidentFormDefaults(report),
    resolver,
    mode: 'onChange',
    shouldUnregister: false,
    shouldFocusError: false,
  });
}
