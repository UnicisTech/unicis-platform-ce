import { useTranslation } from 'next-i18next';
import type { Task } from 'types';
import useTeamMembersMap from 'hooks/useTeamMembersMap';
import { getIncidentAuditLogs } from '@/lib/properties/selectors';
import { incidentAuditFields } from '@/lib/incident';
import {
  AuditTimeline,
  type TimelineLog,
} from '@/components/interfaces/Task/AuditTimeline';
import { auditLogHelper } from './auditLogHelper';

export default function IncidentAuditLogs({
  task,
  slug,
}: {
  task: Task;
  slug: string;
}) {
  const { t, i18n } = useTranslation(['common', 'incident']);
  const { membersById, isError } = useTeamMembersMap(slug);
  const logs: TimelineLog[] = getIncidentAuditLogs(task.properties).map(
    (log) => ({
      date: log.date,
      actor: { id: log.actor.id, name: log.actor.name ?? undefined },
      event: log.event,
      diff: log.diff,
    })
  );
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      {isError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('incident:errors.members-display')}
        </p>
      )}
      <AuditTimeline
        key={task.id}
        logs={logs}
        membersById={membersById}
        formatTimestamp={(timestamp) =>
          new Date(timestamp).toLocaleString(locale)
        }
        formatRelativeTime={(timestamp) => {
          const seconds = (timestamp - Date.now()) / 1000;
          const [divisor, unit]: [number, Intl.RelativeTimeFormatUnit] =
            Math.abs(seconds) < 60
              ? [1, 'second']
              : Math.abs(seconds) < 3600
                ? [60, 'minute']
                : Math.abs(seconds) < 86400
                  ? [3600, 'hour']
                  : [86400, 'day'];
          return new Intl.RelativeTimeFormat(locale, {
            numeric: 'auto',
          }).format(Math.round(seconds / divisor), unit);
        }}
        translateEvent={(event) => t(event)}
        translateField={(field) =>
          incidentAuditFields.some((name) => name === field)
            ? t(`incident:fields.${field}`)
            : field
        }
        renderDiff={(log) => {
          if (!log.diff) return null;
          const { field, prevValue, nextValue } = log.diff;
          const hasPrevious = prevValue !== undefined && prevValue !== null;
          const hasNext = nextValue !== undefined && nextValue !== null;
          return (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {hasPrevious && (
                <span className="inline-flex min-w-0 max-w-full rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 line-through">
                  {auditLogHelper(field, prevValue, t, membersById, locale)}
                </span>
              )}
              {hasPrevious && hasNext && (
                <span
                  aria-hidden="true"
                  className="text-[11px] text-slate-500 dark:text-slate-400"
                >
                  →
                </span>
              )}
              {hasNext && (
                <span className="inline-flex min-w-0 max-w-full rounded-md bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                  {auditLogHelper(field, nextValue, t, membersById, locale)}
                </span>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}
