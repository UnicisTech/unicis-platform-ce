import { useTranslation } from 'next-i18next';
import type { IncidentStatus } from 'types/incident';

const STATUS_CLASSES: Record<IncidentStatus, string> = {
  pending: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  start: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400',
  declared:
    'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400',
  stable: 'bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400',
  active:
    'bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400',
  resolved:
    'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-400',
  completed:
    'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-400',
};

export default function IncidentStatusBadge({
  status,
}: {
  status: IncidentStatus;
}) {
  const { t } = useTranslation(['common', 'incident']);
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASSES[status]}`}
    >
      {t(`incident:status.${status}`)}
    </span>
  );
}
