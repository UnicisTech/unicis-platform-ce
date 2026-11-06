import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import LinkedDocumentsSection from '@/components/interfaces/Task/LinkedDocumentsSection';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { GetServerSidePropsContext } from 'next';
import {
  Error,
  Loading,
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
  TaskRecurrenceBadge,
} from '@/components/shared';
import {
  Attachments,
  Comments,
  CommentsTab,
  TaskDetails,
  TaskAuditLogs,
  TaskTab,
} from '@/components/interfaces/Task';
import {
  toTaskPanelId,
  toTaskTabId,
} from '@/components/interfaces/Task/TaskTab';
import { CscAuditLogs, CscPanel } from '@/components/interfaces/csc';
import {
  RpaPanel,
  RpaAuditLogs,
  CreateProcedureTest,
} from '@/components/interfaces/rpa';
import {
  CreateRiskManagementRisk,
  RiskManagementTaskPanel,
  RmAuditLogs,
} from '@/components/interfaces/risk-management';
import useTask from 'hooks/useTask';
import useTeam from 'hooks/useTeam';
import useCanAccess from 'hooks/useCanAccess';
import useISO from 'hooks/useISO';
import type { Team } from 'types';
import {
  TiaAuditLogs,
  TiaPanel,
  CreateProcedure as CreateTiaProcedure,
} from '@/components/interfaces/tia';
import {
  CreatePiaRisk,
  PiaPanel,
  PiaAuditLogs,
} from '@/components/interfaces/pia';
import useRpaCreation from 'hooks/useRpaCreation';
import { Button } from '@/components/shadcn/ui/button';
import {
  getIncidentReport,
  getPiaRisk,
  getRmRisk,
  getTiaProcedure,
} from '@/lib/properties';
import {
  IncidentReportDialog,
  IncidentTaskPanel,
  IncidentAuditLogs,
  DeleteIncidentReport,
} from '@/components/interfaces/incident-management';

// ── Direction B panel card ─────────────────────────────────────────────────────
const Panel = ({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <ManagementCard className="mt-4">
    <ManagementCardHeader title={title} action={action} />
    <ManagementCardContent>{children}</ManagementCardContent>
  </ManagementCard>
);

const TaskById = () => {
  const [tiaVisible, setTiaVisible] = useState(false);
  const [piaVisible, setPiaVisible] = useState(false);
  const [rmVisible, setRmVisible] = useState(false);
  const [incidentVisible, setIncidentVisible] = useState(false);
  const [incidentDeleteVisible, setIncidentDeleteVisible] = useState(false);

  const [activeTab, setActiveTab] = useState('Overview');
  const [activeCommentTab, setActiveCommentTab] = useState('Comments');

  const router = useRouter();
  const { t } = useTranslation(['common', 'incident']);
  const { taskNumber, slug } = router.query as {
    slug: string;
    taskNumber: string;
  };
  const { canAccess } = useCanAccess(slug);

  const { team, isLoading: teamLoading, isError: teamError } = useTeam(slug);
  const { task, isLoading, isError, mutateTask } = useTask(
    slug as string,
    taskNumber as string
  );

  const { ISO } = useISO(team);
  const rpaState = useRpaCreation(task);

  if (isLoading || teamLoading || !ISO) return <Loading />;
  if (!task || !team || isError || teamError)
    return <Error message={(isError || teamError)?.message || ''} />;

  const incidentReport = getIncidentReport(task.properties);

  return (
    <>
      {task.recurrenceScheduleId && (
        <div className="flex items-center gap-2 mb-3">
          <TaskRecurrenceBadge />
        </div>
      )}

      {/* Module tabs */}
      <TaskTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* ── Overview ─────────────────────────────────────────────────── */}
      {activeTab === 'Overview' && (
        <ManagementCard
          id={toTaskPanelId('Overview')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Overview')}
        >
          <TaskDetails task={task} team={team as Team} />
        </ManagementCard>
      )}

      {/* ── Processing Activities ────────────────────────────────────── */}
      {activeTab === 'Processing Activities' && (
        <div
          id={toTaskPanelId('Processing Activities')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Processing Activities')}
        >
          <Panel
            title={t('processing-activities-panel')}
            action={
              canAccess('task', ['update']) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[12px] h-7"
                  onClick={() => rpaState.setIsRpaOpen(!rpaState.isRpaOpen)}
                >
                  {t('create-rpa')}
                </Button>
              ) : undefined
            }
          >
            <div className="p-4">
              <RpaPanel task={task} slug={slug} />
            </div>
          </Panel>
        </div>
      )}

      {/* ── Transfer Impact Assessment ───────────────────────────────── */}
      {activeTab === 'Transfer Impact Assessment' && (
        <div
          id={toTaskPanelId('Transfer Impact Assessment')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Transfer Impact Assessment')}
        >
          <Panel
            title={t('transfer-impact-assessment-panel')}
            action={
              canAccess('task', ['update']) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[12px] h-7"
                  onClick={() => setTiaVisible(!tiaVisible)}
                >
                  {t('create-tia')}
                </Button>
              ) : undefined
            }
          >
            <div className="p-4">
              <TiaPanel task={task} />
            </div>
          </Panel>
        </div>
      )}

      {/* ── Cybersecurity Controls ───────────────────────────────────── */}
      {activeTab === 'Cybersecurity Controls' && (
        <div
          id={toTaskPanelId('Cybersecurity Controls')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Cybersecurity Controls')}
        >
          <Panel title={t('cybersecurity-controls-panel')}>
            <div className="p-4">
              <CscPanel task={task} team={team} mutateTask={mutateTask} />
            </div>
          </Panel>
        </div>
      )}

      {/* ── Privacy Impact Assessment ────────────────────────────────── */}
      {activeTab === 'Privacy Impact Assessment' && (
        <div
          id={toTaskPanelId('Privacy Impact Assessment')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Privacy Impact Assessment')}
        >
          <Panel
            title={t('privacy-impact-assessment-panel')}
            action={
              canAccess('task', ['update']) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[12px] h-7"
                  onClick={() => setPiaVisible(!piaVisible)}
                >
                  {t('create-pia')}
                </Button>
              ) : undefined
            }
          >
            <div className="p-4">
              <PiaPanel task={task} />
            </div>
          </Panel>
        </div>
      )}

      {/* ── Risk Management ─────────────────────────────────────────── */}
      {activeTab === 'Risk Management' && (
        <div
          id={toTaskPanelId('Risk Management')}
          role="tabpanel"
          aria-labelledby={toTaskTabId('Risk Management')}
        >
          <Panel
            title={t('risk-management-panel')}
            action={
              canAccess('task', ['update']) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[12px] h-7"
                  onClick={() => setRmVisible(!rmVisible)}
                >
                  {t('rm-register-risk-record')}
                </Button>
              ) : undefined
            }
          >
            <div className="p-4">
              <RiskManagementTaskPanel task={task} slug={slug} />
            </div>
          </Panel>
        </div>
      )}

      {activeTab === 'Incident Management' &&
        canAccess('incident', ['read']) && (
          <div
            id={toTaskPanelId('Incident Management')}
            role="tabpanel"
            aria-labelledby={toTaskTabId('Incident Management')}
          >
            <Panel
              title={t('incident-report')}
              action={
                canAccess('task', ['update']) ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIncidentVisible(true)}
                    >
                      {t(
                        incidentReport
                          ? 'incident:dialog.edit-title'
                          : 'incident:dialog.create-title'
                      )}
                    </Button>
                    {incidentReport && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:hover:bg-red-800"
                        aria-label={t('incident:actions.delete', {
                          id: `INC-${task.taskNumber}`,
                          name: task.title,
                        })}
                        onClick={() => setIncidentDeleteVisible(true)}
                      >
                        {t('delete')}
                      </Button>
                    )}
                  </div>
                ) : undefined
              }
            >
              <div className="p-4">
                <IncidentTaskPanel task={task} slug={slug} />
              </div>
            </Panel>
          </div>
        )}

      {/* ── Dialogs ─────────────────────────────────────────────────── */}
      <IncidentReportDialog
        open={incidentVisible}
        onOpenChange={setIncidentVisible}
        selectedTask={task}
        prevReport={incidentReport}
        mutateTasks={mutateTask}
      />
      <DeleteIncidentReport
        task={task}
        slug={slug}
        open={incidentDeleteVisible}
        onOpenChange={setIncidentDeleteVisible}
        mutateTasks={mutateTask}
      />
      {tiaVisible && (
        <CreateTiaProcedure
          open={tiaVisible}
          onOpenChange={setTiaVisible}
          selectedTask={task}
          prevProcedure={getTiaProcedure(task.properties)}
          mutateTasks={mutateTask}
        />
      )}
      <CreateProcedureTest mutateTasks={mutateTask} {...rpaState} />
      {piaVisible && (
        <CreatePiaRisk
          open={piaVisible}
          onOpenChange={setPiaVisible}
          selectedTask={task}
          prevRisk={getPiaRisk(task.properties)}
          mutateTasks={mutateTask}
        />
      )}
      {rmVisible && (
        <CreateRiskManagementRisk
          open={rmVisible}
          onOpenChange={setRmVisible}
          selectedTask={task}
          prevRisk={getRmRisk(task.properties)}
          mutateTasks={mutateTask}
        />
      )}

      {/* ── Attachments ─────────────────────────────────────────────── */}
      <Panel title={t('attachments')}>
        <div className="p-4">
          <Attachments task={task} mutateTask={mutateTask} />
          <LinkedDocumentsSection slug={slug} taskNumber={task.taskNumber} />
        </div>
      </Panel>

      {/* ── Comments / Activity ─────────────────────────────────────── */}
      <div className="mt-4 mb-1">
        <CommentsTab
          activeTab={activeCommentTab}
          setActiveTab={setActiveCommentTab}
        />
      </div>

      {activeCommentTab === 'Comments' ? (
        <div
          id="comments-panel-comments"
          role="tabpanel"
          aria-labelledby="comments-tab-comments"
        >
          <Panel title={t('comments')}>
            <div className="p-4">
              <Comments slug={slug} taskNumber={taskNumber} />
            </div>
          </Panel>
        </div>
      ) : (
        <div
          id="comments-panel-activity"
          role="tabpanel"
          aria-labelledby="comments-tab-activity"
        >
          <Panel title={t('task-activity')}>
            <div className="p-4">
              <TaskAuditLogs task={task} />
            </div>
          </Panel>
          <Panel title={t('rpa-audit-logs')}>
            <div className="p-4">
              <RpaAuditLogs task={task} slug={slug} />
            </div>
          </Panel>
          <Panel title={t('tia-audit-logs')}>
            <div className="p-4">
              <TiaAuditLogs task={task} slug={slug} />
            </div>
          </Panel>
          <Panel title={t('csc-audit-logs')}>
            <div className="p-4">
              <CscAuditLogs task={task} />
            </div>
          </Panel>
          <Panel title={t('pia-audit-logs')}>
            <div className="p-4">
              <PiaAuditLogs task={task} />
            </div>
          </Panel>
          <Panel title={t('rm-audit-logs')}>
            <div className="p-4">
              <RmAuditLogs task={task} slug={slug} />
            </div>
          </Panel>
          {canAccess('incident', ['read']) && (
            <Panel title={t('incident-audit-logs')}>
              <div className="p-4">
                <IncidentAuditLogs task={task} slug={slug} />
              </div>
            </Panel>
          )}
        </div>
      )}
    </>
  );
};

export async function getServerSideProps({
  locale,
}: GetServerSidePropsContext) {
  const cscTranslations = [
    'csc/iso-2013',
    'csc/iso-2022',
    'csc/mvsp',
    'csc/nistcsfv2',
    'csc/eunis2',
    'csc/eunis2_2024_2690',
    'csc/ccb_cff_2023',
    'csc/ccb_cff_2025',
    'csc/gdpr',
    'csc/cisv81',
    'csc/soc2v2',
    'csc/c5_2020',
  ];

  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, [
            'common',
            'rpa',
            'tia',
            'pia',
            'rm',
            'documentation',
            'incident',
            ...cscTranslations,
          ])
        : {}),
    },
  };
}

export default TaskById;
