import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import type { Task } from 'types';
import useCanAccess from 'hooks/useCanAccess';
import useTeamTasks from 'hooks/useTeamTasks';
import useTeam from 'hooks/useTeam';
import { taskHasIncidentReport } from '@/lib/properties/selectors';
import { ModuleEmptyState } from '@/components/shared/ModuleEmptyState';
import { Button } from '@/components/shadcn/ui/button';
import IncidentReportDialog from './incident-form/IncidentReportDialog';
import DeleteIncidentReport from './DeleteIncidentReport';
import IncidentsTable from './IncidentsTable';

export default function IncidentManagementDashboard() {
  const { t } = useTranslation(['common', 'incident']);
  const { query } = useRouter();
  const slug = typeof query.slug === 'string' ? query.slug : '';
  const { team } = useTeam(slug || undefined);
  const { tasks, isLoading, isError, mutateTasks } = useTeamTasks(
    slug || undefined
  );
  const {
    canAccess,
    isLoading: accessLoading,
    isError: accessError,
  } = useCanAccess(slug);
  const incidents = useMemo(
    () => (tasks ?? []).filter(taskHasIncidentReport),
    [tasks]
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editTask, setEditTask] = useState<Task | undefined>();
  const [deleteTask, setDeleteTask] = useState<Task | null>(null);
  const canWrite = canAccess('task', ['update']);
  if (!slug || accessLoading)
    return <p role="status">{t('incident:loading')}</p>;
  if (accessError || !canAccess('incident', ['read']))
    return (
      <p role="alert" className="text-sm text-red-700 dark:text-red-400">
        {t('errors.forbiddenResource')}
      </p>
    );
  if (isLoading) return <p role="status">{t('incident:loading')}</p>;
  if (isError || !tasks)
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('incident:errors.tasks-load')}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void mutateTasks().catch(() => {});
          }}
        >
          {t('incident:actions.retry')}
        </Button>
      </div>
    );
  const create = () => {
    setEditTask(undefined);
    setFormOpen(true);
  };
  const createButton = canWrite ? (
    <Button type="button" onClick={create}>
      {t('incident:dialog.create-title')}
    </Button>
  ) : null;
  return (
    <section aria-label={t('incident-management')} className="min-w-0">
      {incidents.length === 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
          {createButton}
        </div>
      )}
      {incidents.length === 0 ? (
        <ModuleEmptyState
          icon="/unicis-incident-logo.svg"
          title={t('incident:empty-state.title')}
          description={t('incident:empty-state.description')}
          ctaLabel={canWrite ? t('incident:dialog.create-title') : undefined}
          onCta={canWrite ? create : undefined}
        />
      ) : (
        <IncidentsTable
          slug={slug}
          tasks={incidents}
          teamName={team?.name}
          actions={createButton}
          editHandler={(task) => {
            setEditTask(task);
            setFormOpen(true);
          }}
          deleteHandler={setDeleteTask}
        />
      )}
      <IncidentReportDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        tasks={tasks}
        selectedTask={editTask}
        mutateTasks={mutateTasks}
      />
      {deleteTask && (
        <DeleteIncidentReport
          task={deleteTask}
          slug={slug}
          open
          onOpenChange={(open) => {
            if (!open) setDeleteTask(null);
          }}
          mutateTasks={mutateTasks}
        />
      )}
    </section>
  );
}
