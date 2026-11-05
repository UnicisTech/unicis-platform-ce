import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { useForm, type FieldErrors } from 'react-hook-form';
import { mutate } from 'swr';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import type { Task } from 'types';
import type { IncidentReportInterface } from 'types/incident';
import useTeamMembers from 'hooks/useTeamMembers';
import useCanAccess from 'hooks/useCanAccess';
import {
  getIncidentReport,
  hasIncidentReport,
} from '@/lib/properties/selectors';
import { isJsonObject } from '@/lib/properties/json';
import { incidentReportWriteSchema } from '@/lib/properties/schemas/incident';
import { incidentAuditFields, steps } from '@/lib/incident';
import { Button } from '@/components/shadcn/ui/button';
import { Form } from '@/components/shadcn/ui/form';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import { Stepper } from '@/components/shadcn/ui/stepper';
import TaskPicker from '@/components/shared/shadcn/TaskPicker';
import useIncidentReportForm from './hooks/useIncidentReportForm';
import {
  getIncidentFormDefaults,
  incidentStepFields,
  type IncidentField,
} from './types';
import IncidentDetailsStep from './steps/IncidentDetailsStep';
import DescriptionScopeStep from './steps/DescriptionScopeStep';
import ResponseRemediationStep from './steps/ResponseRemediationStep';
import LegalCrossBorderStep from './steps/LegalCrossBorderStep';

export interface IncidentReportDialogProps {
  prevReport?: IncidentReportInterface;
  selectedTask?: Task;
  tasks?: Task[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  completeCallback?: () => void | Promise<void>;
  mutateTasks: () => void | Promise<unknown>;
}

export default function IncidentReportDialog(props: IncidentReportDialogProps) {
  const { query } = useRouter();
  const slug = typeof query.slug === 'string' ? query.slug : '';
  // Mount a fresh form for each opening/task/team; background revalidation must
  // not reset a draft while the same dialog is open.
  if (!props.open || !slug) return null;
  return (
    <IncidentReportSession
      key={`${slug}:${props.selectedTask?.id ?? 'new'}`}
      {...props}
      slug={slug}
    />
  );
}

function IncidentReportSession({
  slug,
  selectedTask,
  prevReport,
  tasks = [],
  onOpenChange,
  mutateTasks,
  completeCallback,
}: IncidentReportDialogProps & { slug: string }) {
  const { t } = useTranslation(['common', 'incident']);
  const {
    members,
    isLoading: membersLoading,
    isError: membersError,
    mutateTeamMembers,
  } = useTeamMembers(slug);
  const {
    canAccess,
    isLoading: permissionsLoading,
    isError: permissionsError,
  } = useCanAccess(slug);
  const canWrite = canAccess('task', ['update']);
  const [initialReport] = useState(() =>
    selectedTask
      ? prevReport ?? getIncidentReport(selectedTask.properties)
      : undefined
  );
  const [task, setTask] = useState<Task | undefined>(selectedTask);
  const [currentStep, setCurrentStep] = useState(selectedTask ? 1 : 0);
  const [furthestStep, setFurthestStep] = useState(selectedTask ? 1 : 0);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const navigatingRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const pendingFocus = useRef<IncidentField | null>(null);
  const focusRootError = useRef(false);
  const headingId = useId();
  const reporterIds = useMemo(
    () => members?.map(({ user }) => user.id),
    [members]
  );
  const form = useIncidentReportForm(initialReport, reporterIds);
  const taskForm = useForm<{ task: Task }>({
    mode: 'onChange',
  });
  const eligibleTasks = tasks.filter(
    (candidate) => !hasIncidentReport(candidate.properties)
  );
  const blocked =
    membersLoading ||
    !!membersError ||
    !members ||
    permissionsLoading ||
    permissionsError ||
    !canWrite;
  const rootError = form.formState.errors.root?.server?.message;
  const reporters = (members ?? []).map(({ user }) => ({
    value: user.id,
    label: user.name || user.email || t('not-found'),
  }));
  if (
    initialReport?.ReporterId &&
    !reporterIds?.includes(initialReport.ReporterId)
  ) {
    reporters.push({
      value: initialReport.ReporterId,
      label: t('incident:dialog.unavailable-reporter'),
    });
  }

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const field = pendingFocus.current;
    pendingFocus.current = null;
    if (field) form.setFocus(field);
    else headingRef.current?.focus();
  }, [currentStep, form]);

  useEffect(() => {
    if (rootError && focusRootError.current) {
      errorRef.current?.focus();
      focusRootError.current = false;
    }
  }, [rootError]);

  const focusField = (field: IncidentField) => {
    const step =
      incidentStepFields.findIndex((fields) => fields.includes(field)) + 1;
    if (step === currentStep) form.setFocus(field);
    else {
      pendingFocus.current = field;
      setCurrentStep(step);
    }
  };

  const showValidationErrors = (errors: FieldErrors) => {
    const field = incidentAuditFields.find((name) => errors[name]);
    if (field) focusField(field);
  };

  const showApiError = (status: number, payload: unknown) => {
    const apiError =
      isJsonObject(payload) && isJsonObject(payload.error)
        ? payload.error
        : undefined;
    const issues = Array.isArray(apiError?.issues) ? apiError.issues : [];
    let firstField: IncidentField | undefined;
    for (const issue of issues) {
      if (
        !isJsonObject(issue) ||
        !Array.isArray(issue.path) ||
        (issue.path[0] !== 'nextReport' && issue.path[0] !== 'changes')
      )
        continue;
      const fieldName = issue.path[1];
      const field = incidentAuditFields.find((name) => name === fieldName);
      if (!field) continue;
      form.setError(field, {
        type: 'server',
        message:
          field === 'ReporterId'
            ? t('incident:validation.reporter-invalid')
            : t('incident:validation.server-field', {
                field: t(`incident:fields.${field}`),
              }),
      });
      firstField ??= field;
    }
    const message =
      status === 401
        ? t('incident:errors.session-expired')
        : status === 403
          ? t('errors.forbiddenResource')
          : status === 409
            ? t('incident:errors.report-exists')
            : status === 404
              ? t(
                  apiError?.message === 'Incident report not found'
                    ? 'incident:errors.report-not-found'
                    : 'incident:errors.task-not-found'
                )
              : status === 400
                ? t('incident:errors.validation')
                : t('errors.requestFailed');
    form.setError('root.server', { message });
    focusRootError.current = !firstField;
    if (firstField) focusField(firstField);
    if (firstField === 'ReporterId') void mutateTeamMembers().catch(() => {});
  };

  const save = form.handleSubmit(async (values) => {
    if (!task || blocked || savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    let committed = false;
    try {
      const nextReport = incidentReportWriteSchema.parse(values);
      const nextValues = getIncidentFormDefaults(nextReport);
      const previousValues = getIncidentFormDefaults(initialReport);
      const changes = Object.fromEntries(
        incidentAuditFields
          .filter((field) => nextValues[field] !== previousValues[field])
          .map((field) => [field, nextValues[field]])
      );
      const response = await fetch(
        `/api/teams/${slug}/tasks/${task.taskNumber}/incident`,
        {
          method: initialReport ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(initialReport ? { changes } : { nextReport }),
        }
      );
      const payload: unknown = await response.json();
      if (
        !response.ok ||
        !isJsonObject(payload) ||
        payload.error ||
        !isJsonObject(payload.data) ||
        !isJsonObject(payload.data.task)
      ) {
        showApiError(response.status, payload);
        return;
      }
      committed = true;
      // A cache/callback failure after commit must never invite a second POST.
      const refreshed = await Promise.allSettled([
        mutate(`/api/teams/${slug}/tasks`),
        mutate(
          `/api/teams/${slug}/tasks/${task.taskNumber}?includeComments=false`
        ),
        Promise.resolve().then(mutateTasks),
        Promise.resolve().then(() => completeCallback?.()),
      ]);
      toast.success(t(initialReport ? 'incident-updated' : 'incident-created'));
      if (refreshed.some((result) => result.status === 'rejected')) {
        toast.error(t('incident:errors.refresh-failed'));
      }
      onOpenChange(false);
    } catch {
      if (!committed) {
        focusRootError.current = true;
        form.setError('root.server', { message: t('errors.requestFailed') });
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, showValidationErrors);

  const advance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (blocked || savingRef.current || navigatingRef.current) return;
    navigatingRef.current = true;
    form.clearErrors('root.server');
    try {
      if (currentStep === 0) {
        await taskForm.handleSubmit(({ task: chosen }) => {
          if (!eligibleTasks.some((candidate) => candidate.id === chosen.id)) {
            taskForm.setError(
              'task',
              { message: t('incident:validation.task-unavailable') },
              { shouldFocus: true }
            );
            return;
          }
          if (task?.id !== chosen.id) {
            form.reset(getIncidentFormDefaults());
            setFurthestStep(1);
          }
          setTask(chosen);
          setCurrentStep(1);
        })();
      } else if (currentStep < 4) {
        const valid = await form.trigger(incidentStepFields[currentStep - 1], {
          shouldFocus: true,
        });
        if (valid) {
          setFurthestStep((previous) => Math.max(previous, currentStep + 1));
          setCurrentStep(currentStep + 1);
        }
      } else await save();
    } finally {
      navigatingRef.current = false;
    }
  };

  const changeStep = async (index: number) => {
    const target = index + 1;
    if (
      blocked ||
      savingRef.current ||
      navigatingRef.current ||
      (!initialReport && target > furthestStep)
    )
      return;
    navigatingRef.current = true;
    try {
      if (
        target <= currentStep ||
        (await form.trigger(incidentStepFields[currentStep - 1], {
          shouldFocus: true,
        }))
      )
        setCurrentStep(target);
    } finally {
      navigatingRef.current = false;
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!savingRef.current) onOpenChange(open);
      }}
    >
      <DialogContent
        closeDisabled={isSaving}
        className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (currentStep === 0) taskForm.setFocus('task');
          else headingRef.current?.focus();
        }}
      >
        <Form {...form}>
          <form
            onSubmit={advance}
            noValidate
            aria-busy={isSaving}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden"
          >
            <DialogHeader className="shrink-0 pr-6">
              <DialogTitle>
                {t(
                  initialReport
                    ? 'incident:dialog.edit-title'
                    : 'incident:dialog.create-title'
                )}
              </DialogTitle>
              <DialogDescription>
                {t('incident:dialog.description')}
              </DialogDescription>
              {currentStep > 0 && (
                <Stepper
                  steps={steps.map((step) => t(`incident:steps.${step}`))}
                  currentStep={currentStep - 1}
                  onStepChange={(index) => {
                    void changeStep(index);
                  }}
                  isStepDisabled={(index) =>
                    isSaving ||
                    blocked ||
                    (!initialReport && index + 1 > furthestStep)
                  }
                />
              )}
            </DialogHeader>
            <div
              ref={bodyRef}
              className="w-full flex-1 min-h-0 overflow-y-auto px-1 space-y-4"
            >
              {task && currentStep > 0 && (
                <p className="break-words text-[13px] text-slate-700 dark:text-slate-200 [overflow-wrap:anywhere]">{`INC-${task.taskNumber} · ${task.title}`}</p>
              )}
              <h2
                ref={headingRef}
                id={headingId}
                tabIndex={-1}
                className="text-sm font-semibold outline-none"
              >
                {currentStep === 0
                  ? t('incident:dialog.choose-task')
                  : t(`incident:steps.${steps[currentStep - 1]}`)}
              </h2>
              {(membersLoading || permissionsLoading) && (
                <p
                  role="status"
                  className="text-sm text-slate-500 dark:text-slate-400"
                >
                  {t('incident:dialog.loading')}
                </p>
              )}
              {membersError && (
                <div
                  role="alert"
                  className="space-y-2 text-sm text-red-700 dark:text-red-400"
                >
                  <p>{t('incident:errors.members-load')}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      void mutateTeamMembers();
                    }}
                  >
                    {t('incident:dialog.retry-members')}
                  </Button>
                </div>
              )}
              {!permissionsLoading && (permissionsError || !canWrite) && (
                <p
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-400"
                >
                  {t('errors.forbiddenResource')}
                </p>
              )}
              {rootError && (
                <p
                  ref={errorRef}
                  tabIndex={-1}
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-400"
                >
                  {rootError}
                </p>
              )}
              <fieldset
                disabled={isSaving || blocked}
                aria-labelledby={headingId}
                className="min-w-0 space-y-4"
              >
                {currentStep === 0 && (
                  <Form {...taskForm}>
                    <TaskPicker
                      control={taskForm.control}
                      name="task"
                      tasks={eligibleTasks}
                      requiredMessage={t('incident:validation.task-required')}
                    />
                    {eligibleTasks.length === 0 && (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t('incident:dialog.no-tasks')}
                      </p>
                    )}
                  </Form>
                )}
                {currentStep === 1 && (
                  <IncidentDetailsStep reporters={reporters} />
                )}
                {currentStep === 2 && <DescriptionScopeStep />}
                {currentStep === 3 && <ResponseRemediationStep />}
                {currentStep === 4 && <LegalCrossBorderStep />}
              </fieldset>
            </div>
            <DialogFooter className="shrink-0 flex flex-wrap justify-end gap-2 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={() => onOpenChange(false)}
              >
                {t('close')}
              </Button>
              {currentStep > (selectedTask ? 1 : 0) && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => setCurrentStep(currentStep - 1)}
                >
                  {t('back')}
                </Button>
              )}
              <Button
                type="submit"
                disabled={
                  isSaving ||
                  blocked ||
                  form.formState.isValidating ||
                  (currentStep === 0 && eligibleTasks.length === 0)
                }
              >
                {isSaving && (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                )}
                {isSaving
                  ? t('saving')
                  : currentStep < 4
                    ? t('next')
                    : t('save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
