import { MultiSelect } from '@/components/shadcn/ui/multi-select';
import { useTranslation } from 'next-i18next';
import { taskModuleKeys, taskPriorities } from '@/lib/tasks';
import { documentationModuleKey } from '@/lib/tasks/moduleFilter';

const moduleLabels: Record<(typeof taskModuleKeys)[number], string> = {
  rpa_procedure: 'RPA',
  tia_procedure: 'TIA',
  pia_risk: 'PIA',
  rm_risk: 'RM',
  csc_controls: 'CSC',
  incident_report: 'INC',
};

// Long translated placeholders must shrink inside a wrapping filter toolbar.
const filterClassName =
  'min-w-0 [&>div]:min-w-0 [&>div>span]:min-w-0 [&>div>span]:truncate [&>div>svg]:shrink-0';

type Props = {
  selectedStatuses: string[];
  setSelectedStatuses: (val: string[]) => void;
  selectedPriorities: string[];
  setSelectedPriorities: (val: string[]) => void;
  selectedModules: string[];
  setSelectedModules: (val: string[]) => void;
  showDocumentationModule?: boolean;
};

const TaskFilters = ({
  selectedStatuses,
  setSelectedStatuses,
  selectedPriorities,
  setSelectedPriorities,
  selectedModules,
  setSelectedModules,
  showDocumentationModule = false,
}: Props) => {
  const { t } = useTranslation('common');
  const moduleOptions: { label: string; value: string }[] = taskModuleKeys.map(
    (value) => ({ label: moduleLabels[value], value })
  );
  if (showDocumentationModule) {
    moduleOptions.push({ label: 'PLM', value: documentationModuleKey });
  }
  const statusOptions = [
    { label: t('task-statuses.todo'), value: 'todo' },
    { label: t('task-statuses.inprogress'), value: 'inprogress' },
    { label: t('task-statuses.inreview'), value: 'inreview' },
    { label: t('task-statuses.feedback'), value: 'feedback' },
    { label: t('task-statuses.done'), value: 'done' },
    { label: t('task-statuses.failed'), value: 'failed' },
  ];
  const priorityOptions = taskPriorities.map((priority) => ({
    label: t(`task-priorities.${priority}`),
    value: priority,
  }));

  return (
    <div className="flex flex-wrap gap-2">
      <div className="flex-1 min-w-[150px]">
        <MultiSelect
          options={statusOptions}
          defaultValue={selectedStatuses}
          onValueChange={setSelectedStatuses}
          placeholder={t('filter-by-status')}
          title={t('filter-by-status')}
          className={filterClassName}
          maxCount={3}
        />
      </div>

      <div className="flex-1 min-w-[150px]">
        <MultiSelect
          options={priorityOptions}
          defaultValue={selectedPriorities}
          onValueChange={setSelectedPriorities}
          placeholder={t('filter-by-priority')}
          title={t('filter-by-priority')}
          className={filterClassName}
          maxCount={3}
        />
      </div>

      <div className="flex-1 min-w-[150px]">
        <MultiSelect
          options={moduleOptions}
          defaultValue={selectedModules}
          onValueChange={setSelectedModules}
          placeholder={t('filter-by-module')}
          title={t('filter-by-module')}
          className={filterClassName}
          maxCount={3}
        />
      </div>
    </div>
  );
};

export default TaskFilters;
