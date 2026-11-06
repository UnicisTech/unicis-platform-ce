import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'next-i18next';
import type { Task } from 'types';
import type { IncidentReportInterface } from 'types/incident';
import useTeamMembersMap from 'hooks/useTeamMembersMap';
import { getIncidentReport } from '@/lib/properties/selectors';
import { steps } from '@/lib/incident';
import { formatIncidentDate } from '@/lib/incident/helpers';
import Field from '@/components/shared/atlaskit/Field';
import MemberName from '@/components/shared/MemberName';
import IncidentStatusBadge from '@/components/shared/IncidentStatusBadge';
import IncidentSeverityBadge from '@/components/shared/IncidentSeverityBadge';
import { incidentStepFields, type IncidentField } from './incident-form/types';

export default function IncidentTaskPanel({
  task,
  slug,
}: {
  task: Task;
  slug: string;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const report = getIncidentReport(task.properties);
  if (!report)
    return (
      <p className="text-[13px] text-slate-500 dark:text-slate-400">
        {t('incident-has-not-been-created-for-this-task')}
      </p>
    );
  return (
    <ReportDetails key={task.id} task={task} slug={slug} report={report} />
  );
}

function ReportDetails({
  task,
  slug,
  report,
}: {
  task: Task;
  slug: string;
  report: IncidentReportInterface;
}) {
  const { t, i18n } = useTranslation(['common', 'incident']);
  const { membersById, isLoading, isError } = useTeamMembersMap(slug);
  const [activeTab, setActiveTab] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const changeTabByKey = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % steps.length
        : event.key === 'ArrowLeft'
          ? (index + steps.length - 1) % steps.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? steps.length - 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    setActiveTab(target);
    tabRefs.current[target]?.focus();
  };
  const value = (field: IncidentField) => {
    if (field === 'Status')
      return <IncidentStatusBadge status={report.Status} />;
    if (field === 'Severity')
      return <IncidentSeverityBadge severity={report.Severity} />;
    if (field === 'Classification')
      return t(`incident:classification.${report.Classification}`);
    if (field === 'AttackType')
      return t(`incident:attack-type.${report.AttackType}`);
    if (field === 'ReporterId')
      return isLoading ? (
        t('incident:loading-reporter')
      ) : (
        <MemberName
          userId={report.ReporterId}
          membersById={membersById}
          fallback={t('not-found')}
        />
      );
    if (field === 'DateOfDetection' || field === 'HandlingDate')
      return report[field] ? (
        <time dateTime={report[field]}>
          {formatIncidentDate(report[field], locale)}
        </time>
      ) : (
        '—'
      );
    if (field === 'SuspectedUnlawfulAct' || field === 'CrossBorderImpact')
      return t(report[field] ? 'yes' : 'no');
    return (
      <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
        {report[field] || '—'}
      </span>
    );
  };
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-[13px] font-medium break-words [overflow-wrap:anywhere]">{`INC-${task.taskNumber} · ${task.title}`}</p>
      {isError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('incident:errors.members-display')}
        </p>
      )}
      <div
        role="tablist"
        aria-label={t('incident:panel.tabs-label')}
        className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 p-[3px]"
      >
        {steps.map((step, index) => (
          <button
            key={step}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === activeTab}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === activeTab ? 0 : -1}
            onClick={() => setActiveTab(index)}
            onKeyDown={(event) => changeTabByKey(event, index)}
            className={`max-w-full px-3 py-[6px] text-[12px] font-medium rounded-md whitespace-normal break-words [overflow-wrap:anywhere] ${index === activeTab ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
          >
            {t(`incident:steps.${step}`)}
          </button>
        ))}
      </div>
      {steps.map((step, index) => (
        <div
          key={step}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={index !== activeTab}
          tabIndex={0}
          className="min-w-0 text-[13px] [overflow-wrap:anywhere]"
        >
          {incidentStepFields[index].map((field) => (
            <Field
              key={field}
              label={t(`incident:fields.${field}`)}
              value={value(field)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
