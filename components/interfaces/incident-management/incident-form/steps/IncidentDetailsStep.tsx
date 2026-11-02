import { useTranslation } from 'next-i18next';
import { useFormContext, useWatch } from 'react-hook-form';
import {
  incidentStatuses,
  incidentClassifications,
  incidentAttackTypes,
  incidentSeverities,
} from 'types/incident';
import { getIncidentToday } from '@/lib/incident/helpers';
import { IncidentSelectField, IncidentTextField } from '../fields';
import type { IncidentReportFormValues } from '../types';

export default function IncidentDetailsStep({
  reporters,
}: {
  reporters: { value: string; label: string }[];
}) {
  const { t } = useTranslation(['common', 'incident']);
  const { control } = useFormContext<IncidentReportFormValues>();
  const detectionDate = useWatch({ control, name: 'DateOfDetection' });
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <IncidentSelectField
        name="Status"
        options={incidentStatuses.map((value) => ({
          value,
          label: t(`incident:status.${value}`),
        }))}
      />
      <IncidentSelectField
        name="Classification"
        options={incidentClassifications.map((value) => ({
          value,
          label: t(`incident:classification.${value}`),
        }))}
      />
      <IncidentSelectField
        name="AttackType"
        options={incidentAttackTypes.map((value) => ({
          value,
          label: t(`incident:attack-type.${value}`),
        }))}
      />
      <IncidentSelectField
        name="Severity"
        options={incidentSeverities.map((value) => ({
          value,
          label: t(`incident:severity.${value}`),
        }))}
      />
      <IncidentTextField
        name="AssetName"
        maxLength={200}
        description={t('incident:descriptions.assetName')}
        placeholder={t('incident:placeholders.assetName')}
      />
      <IncidentSelectField
        name="ReporterId"
        options={reporters}
        disabled={reporters.length === 0}
      />
      <IncidentTextField
        name="DateOfDetection"
        type="date"
        required
        max={getIncidentToday()}
        description={t('incident:descriptions.dateOfDetection')}
      />
      <IncidentTextField
        name="HandlingDate"
        type="date"
        min={detectionDate || undefined}
        description={t('incident:descriptions.handlingDate')}
      />
    </div>
  );
}
