import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import type { TaskWithIncidentReport } from 'types/incident';
import useCanAccess from 'hooks/useCanAccess';
import usePagination from 'hooks/usePagination';
import useTeamMembersMap from 'hooks/useTeamMembersMap';
import { formatIncidentDate } from '@/lib/incident/helpers';
import {
  filterIncidentTasks,
  type IncidentListFilters,
} from '@/lib/incident/list';
import { Button } from '@/components/shadcn/ui/button';
import PaginationControls from '@/components/shadcn/ui/audit-pagination';
import {
  ManagementCard,
  ManagementCardContent,
} from '@/components/shared/ManagementCard';
import IncidentStatusBadge from '@/components/shared/IncidentStatusBadge';
import IncidentSeverityBadge from '@/components/shared/IncidentSeverityBadge';
import IncidentTableToolbar from './IncidentTableToolbar';
import IncidentExportMenu from './IncidentExportMenu';

const TH =
  'px-3 py-2 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide whitespace-nowrap';
const TD = 'px-3 py-2 text-[12px] text-slate-700 dark:text-slate-200';

export default function IncidentsTable({
  slug,
  tasks,
  perPage: initialPerPage = 10,
  editHandler,
  deleteHandler,
  actions,
  teamName = 'Team',
}: {
  slug: string;
  tasks: TaskWithIncidentReport[];
  perPage?: number;
  actions?: ReactNode;
  teamName?: string;
  editHandler: (task: TaskWithIncidentReport) => void;
  deleteHandler: (task: TaskWithIncidentReport) => void;
}) {
  const { t, i18n } = useTranslation(['common', 'incident']);
  const { canAccess } = useCanAccess(slug);
  const canWrite = canAccess('task', ['update']);
  const { membersById, isLoading, isError } = useTeamMembersMap(slug);
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [filters, setFilters] = useState<IncidentListFilters>({
    statuses: [],
    severities: [],
    classifications: [],
  });
  const [perPage, setPerPage] = useState(initialPerPage);
  const selectedTasks = useMemo(
    () => filterIncidentTasks(tasks, filters),
    [tasks, filters]
  );
  const pagination = usePagination(selectedTasks, perPage);
  return (
    <div className="min-w-0 space-y-3">
      <IncidentTableToolbar
        filters={filters}
        onFiltersChange={(value) => {
          setFilters(value);
          pagination.goToPage(1);
        }}
        perPage={perPage}
        onPerPageChange={(value) => {
          setPerPage(value);
          pagination.goToPage(1);
        }}
        actions={
          <>
            <IncidentExportMenu
              tasks={tasks}
              teamName={teamName}
              membersById={membersById}
            />
            {actions}
          </>
        }
      />
      {isError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('incident:errors.members-display')}
        </p>
      )}
      <ManagementCard>
        <ManagementCardContent scrollable>
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
            <caption className="sr-only">{t('incident:table.caption')}</caption>
            <thead className="bg-slate-50 dark:bg-slate-900">
              <tr>
                {[
                  'id',
                  'name',
                  'status',
                  'classification',
                  'attack-type',
                  'severity',
                  'asset-name',
                  'reporter',
                  'date-of-detection',
                ].map((column) => (
                  <th scope="col" key={column} className={TH}>
                    {t(`incident:table.${column}`)}
                  </th>
                ))}
                {canWrite && (
                  <th scope="col" className={TH}>
                    {t('actions')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {selectedTasks.length === 0 && (
                <tr>
                  <td
                    colSpan={canWrite ? 10 : 9}
                    className={`${TD} py-10 text-center`}
                  >
                    {t('incident:list.no-results')}
                  </td>
                </tr>
              )}
              {pagination.pageData.map((task) => {
                const report = task.properties.incident_report;
                const id = `INC-${task.taskNumber}`;
                return (
                  <tr
                    key={task.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors"
                  >
                    <td className={`${TD} whitespace-nowrap`}>
                      <Link
                        href={`/teams/${slug}/tasks/${task.taskNumber}`}
                        aria-label={t('incident:table.open', {
                          id,
                          name: task.title,
                        })}
                        className="font-medium text-ub-blue dark:text-blue-400 hover:underline"
                      >
                        {id}
                      </Link>
                    </td>
                    <td className={`${TD} max-w-[200px]`}>
                      <span className="block truncate" title={task.title}>
                        {task.title}
                      </span>
                    </td>
                    <td className={TD}>
                      <IncidentStatusBadge status={report.Status} />
                    </td>
                    <td className={`${TD} max-w-[150px]`}>
                      <span
                        className="block truncate"
                        title={t(
                          `incident:classification.${report.Classification}`
                        )}
                      >
                        {t(`incident:classification.${report.Classification}`)}
                      </span>
                    </td>
                    <td className={`${TD} max-w-[150px]`}>
                      <span
                        className="block truncate"
                        title={t(`incident:attack-type.${report.AttackType}`)}
                      >
                        {t(`incident:attack-type.${report.AttackType}`)}
                      </span>
                    </td>
                    <td className={TD}>
                      <IncidentSeverityBadge severity={report.Severity} />
                    </td>
                    <td className={`${TD} max-w-[180px]`}>
                      <span className="block truncate" title={report.AssetName}>
                        {report.AssetName || '—'}
                      </span>
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {isLoading
                        ? t('incident:loading-reporter')
                        : membersById.get(report.ReporterId) || t('not-found')}
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>
                      <time dateTime={report.DateOfDetection}>
                        {formatIncidentDate(report.DateOfDetection, locale)}
                      </time>
                    </td>
                    {canWrite && (
                      <td className={TD}>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={t('incident:actions.edit', {
                              id,
                              name: task.title,
                            })}
                            onClick={() => editHandler(task)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="icon"
                            className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:hover:bg-red-800"
                            aria-label={t('incident:actions.delete', {
                              id,
                              name: task.title,
                            })}
                            onClick={() => deleteHandler(task)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ManagementCardContent>
      </ManagementCard>
      {pagination.totalPages > 1 && (
        <PaginationControls
          page={pagination.currentPage}
          totalPages={pagination.totalPages}
          onChange={pagination.goToPage}
          prevButtonDisabled={pagination.prevButtonDisabled}
          nextButtonDisabled={pagination.nextButtonDisabled}
        />
      )}
    </div>
  );
}
