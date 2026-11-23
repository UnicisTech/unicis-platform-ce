import { useTranslation } from 'next-i18next';
import type { IncidentSeverity } from 'types/incident';

const SEVERITY_CLASSES: Record<IncidentSeverity, string> = {
  low: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  medium:
    'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400',
  high: 'bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-400',
  critical: 'bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-400',
};

export default function IncidentSeverityBadge({
  severity,
}: {
  severity: IncidentSeverity;
}) {
  const { t } = useTranslation(['common', 'incident']);
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEVERITY_CLASSES[severity]}`}
    >
      {t(`incident:severity.${severity}`)}
    </span>
  );
}
