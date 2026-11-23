import { useMemo, useState } from 'react';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/shadcn/ui/button';
import { Label } from '@/components/shadcn/ui/label';
import { MultiSelect } from '@/components/shadcn/ui/multi-select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import useTeamTasks from 'hooks/useTeamTasks';
import { docRequest, mutateDocumentation } from '@/hooks/useDocumentation';
import { toastError } from './utils';

type Props = {
  slug: string;
  docId: string;
  linkedTaskNumbers: number[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Multi-select task picker: options read "#taskNumber title"; linked tasks are excluded. */
const LinkTasksDialog = ({
  slug,
  docId,
  linkedTaskNumbers,
  open,
  onOpenChange,
}: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { tasks } = useTeamTasks(slug);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const options = useMemo(
    () =>
      (tasks ?? [])
        .filter((task) => !linkedTaskNumbers.includes(task.taskNumber))
        .map((task) => ({
          value: String(task.taskNumber),
          label: `#${task.taskNumber} ${task.title}`,
        })),
    [tasks, linkedTaskNumbers]
  );

  const submit = async () => {
    setBusy(true);
    try {
      const result = await docRequest<{ created: number; skipped: number }>(
        slug,
        `/${docId}/tasks`,
        'POST',
        {
          taskNumbers: selected.map(Number),
        }
      );
      toast.success(
        t('documentation:linking.result', {
          created: result.created,
          skipped: result.skipped,
        })
      );
      await mutateDocumentation(slug, docId);
      setSelected([]);
      onOpenChange(false);
    } catch (error) {
      toastError(t, error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:linking.link-tasks')}</DialogTitle>
          <DialogDescription>
            {t('documentation:linking.link-tasks-description')}
          </DialogDescription>
        </DialogHeader>
        <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-1.5">
          <Label>{t('documentation:linking.tasks')}</Label>
          <MultiSelect
            key={open ? 'open' : 'closed'}
            options={options}
            defaultValue={[]}
            onValueChange={setSelected}
            maxCount={2}
            modalPopover
            placeholder={t('documentation:linking.select-tasks')}
          />
        </div>
        <DialogFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:cancel')}
          </Button>
          <Button onClick={submit} disabled={busy || selected.length === 0}>
            {t('documentation:linking.link-n-tasks', {
              count: selected.length,
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default LinkTasksDialog;
