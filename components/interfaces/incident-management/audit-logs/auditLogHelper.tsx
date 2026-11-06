import type { TFunction } from 'next-i18next';
import {
  incidentAttackTypes,
  incidentClassifications,
  incidentSeverities,
  incidentStatuses,
} from 'types/incident';
import MemberName from '@/components/shared/MemberName';
import { formatIncidentDate } from '@/lib/incident/helpers';

const enumFields: Record<
  string,
  { namespace: string; values: readonly string[] }
> = {
  Status: { namespace: 'status', values: incidentStatuses },
  Classification: {
    namespace: 'classification',
    values: incidentClassifications,
  },
  AttackType: { namespace: 'attack-type', values: incidentAttackTypes },
  Severity: { namespace: 'severity', values: incidentSeverities },
};

export const auditLogHelper = (
  field: string | undefined,
  value: string | string[] | null | undefined,
  t: TFunction,
  membersById: Map<string, string>,
  locale = 'en'
) => {
  const scalar = Array.isArray(value) ? value.join(', ') : value;
  if (scalar === undefined || scalar === null || scalar === '')
    return <span>{t('incident:audit.unset')}</span>;
  if (field === 'ReporterId')
    return (
      <MemberName
        userId={scalar}
        membersById={membersById}
        fallback={t('not-found')}
      />
    );
  if (field === 'SuspectedUnlawfulAct' || field === 'CrossBorderImpact') {
    if (scalar === 'true' || scalar === 'false')
      return <span>{t(scalar === 'true' ? 'yes' : 'no')}</span>;
  }
  if (field === 'DateOfDetection' || field === 'HandlingDate')
    return <span>{formatIncidentDate(scalar, locale)}</span>;
  const definition = field ? enumFields[field] : undefined;
  if (definition?.values.includes(scalar))
    return <span>{t(`incident:${definition.namespace}.${scalar}`)}</span>;
  return (
    <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
      {scalar}
    </span>
  );
};
