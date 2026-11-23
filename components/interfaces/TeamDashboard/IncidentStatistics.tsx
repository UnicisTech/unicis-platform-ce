import { useMemo } from 'react';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import type { Task } from 'types';
import {
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
} from '@/components/shared';
import useCanAccess from 'hooks/useCanAccess';
import { cn } from '@/components/shadcn/lib/utils';
import { getIncidentReport } from '@/lib/properties/selectors';
import { CLOSED_INCIDENT_STATUSES } from 'types/incident';

const Tile = ({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'amber' | 'red';
}) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
    <p
      className={cn(
        'text-[18px] font-semibold leading-tight',
        tone === 'red' && value > 0 && 'text-red-700 dark:text-red-400',
        tone === 'amber' && value > 0 && 'text-amber-700 dark:text-amber-400',
        (tone === 'neutral' || value === 0) &&
          'text-slate-900 dark:text-slate-100'
      )}
    >
      {value}
    </p>
    <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
  </div>
);

/**
 * Incident Management figures for the Cybersecurity & compliance tab.
 * Hidden when the plan or role has no access, or no incident exists yet.
 */
export default function IncidentStatistics({
  tasks,
  slug,
}: {
  tasks: Task[];
  slug: string;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const { canAccess } = useCanAccess(slug);
  const allowed = canAccess('incident', ['read']);

  const stats = useMemo(() => {
    const reports = tasks
      .map((task) => getIncidentReport(task.properties))
      .filter((report): report is NonNullable<typeof report> => !!report);
    const open = reports.filter(
      (r) => !CLOSED_INCIDENT_STATUSES.includes(r.Status)
    );
    return {
      total: reports.length,
      open: open.length,
      critical: open.filter((r) => r.Severity === 'critical').length,
      high: open.filter((r) => r.Severity === 'high').length,
      closed: reports.length - open.length,
    };
  }, [tasks]);

  if (!allowed || stats.total === 0) return null;

  return (
    <ManagementCard className="mt-3">
      <ManagementCardHeader
        title={t('incident:dashboard.stats-title')}
        action={
          <Link
            href={`/teams/${slug}/incident-management`}
            className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
          >
            {t('incident:dashboard.open')}
          </Link>
        }
      />
      <ManagementCardContent className="p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile
            label={t('incident:dashboard.open-incidents')}
            value={stats.open}
          />
          <Tile
            label={t('incident:dashboard.critical')}
            value={stats.critical}
            tone="red"
          />
          <Tile
            label={t('incident:dashboard.high')}
            value={stats.high}
            tone="amber"
          />
          <Tile label={t('incident:dashboard.closed')} value={stats.closed} />
        </div>
      </ManagementCardContent>
    </ManagementCard>
  );
}
