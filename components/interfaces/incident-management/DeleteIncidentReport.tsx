import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'next-i18next';
import { mutate } from 'swr';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import type { Task } from 'types';
import useCanAccess from 'hooks/useCanAccess';
import { isJsonObject } from '@/lib/properties/json';
import { Button } from '@/components/shadcn/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';

export interface DeleteIncidentReportProps {
  task: Task;
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mutateTasks: () => void | Promise<unknown>;
}

export default function DeleteIncidentReport(props: DeleteIncidentReportProps) {
  if (!props.open) return null;
  return <DeleteSession key={`${props.slug}:${props.task.id}`} {...props} />;
}

function DeleteSession({
  task,
  slug,
  onOpenChange,
  mutateTasks,
}: DeleteIncidentReportProps) {
  const { t } = useTranslation(['common', 'incident']);
  const { canAccess, isLoading, isError } = useCanAccess(slug);
  const canWrite = canAccess('task', ['update']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const remove = async () => {
    if (busyRef.current || isLoading || isError || !canWrite) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    let committed = false;
    try {
      const response = await fetch(
        `/api/teams/${slug}/tasks/${task.taskNumber}/incident`,
        { method: 'DELETE' }
      );
      const payload: unknown = await response.json();
      if (
        !response.ok ||
        !isJsonObject(payload) ||
        payload.error ||
        !isJsonObject(payload.data)
      ) {
        setError(
          response.status === 401
            ? t('incident:errors.session-expired')
            : response.status === 403
              ? t('errors.forbiddenResource')
              : response.status === 404
                ? t('incident:errors.task-not-found')
                : t('errors.requestFailed')
        );
        return;
      }
      committed = true;
      const refreshed = await Promise.allSettled([
        mutate(`/api/teams/${slug}/tasks`),
        mutate(
          `/api/teams/${slug}/tasks/${task.taskNumber}?includeComments=false`
        ),
        Promise.resolve().then(mutateTasks),
      ]);
      toast.success(t('incident-deleted'));
      if (refreshed.some((result) => result.status === 'rejected'))
        toast.error(t('incident:errors.delete-refresh-failed'));
      onOpenChange(false);
    } catch {
      if (!committed) setError(t('errors.requestFailed'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!busyRef.current) onOpenChange(open);
      }}
    >
      <DialogContent
        closeDisabled={busy}
        className="max-w-[95vw] sm:max-w-md max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6"
      >
        <DialogHeader className="shrink-0 pr-6">
          <DialogTitle>{t('incident:delete.title')}</DialogTitle>
          <DialogDescription>
            {t('incident:delete.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto space-y-3 text-sm">
          <p className="font-medium break-words [overflow-wrap:anywhere]">{`INC-${task.taskNumber} · ${task.title}`}</p>
          {!isLoading && (isError || !canWrite) && (
            <p role="alert" className="text-red-700 dark:text-red-400">
              {t('errors.forbiddenResource')}
            </p>
          )}
          {error && (
            <p
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className="text-red-700 dark:text-red-400"
            >
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="shrink-0 flex flex-wrap gap-2 sm:space-x-0">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t('close')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:hover:bg-red-800"
            disabled={busy || isLoading || isError || !canWrite}
            onClick={() => {
              void remove();
            }}
          >
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            {t(busy ? 'incident:delete.deleting' : 'delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
