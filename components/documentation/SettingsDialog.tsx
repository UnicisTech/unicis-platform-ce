import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import { Button } from '@/components/shadcn/ui/button';
import { Checkbox } from '@/components/shadcn/ui/checkbox';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import { docRequest } from '@/hooks/useDocumentation';
import type { ApiResponse } from 'types';
import { toastError } from './utils';

type Settings = {
  requireMinorApproval: boolean;
  segregationOfDuties: boolean;
  retentionYears: number;
  sharingEnabled?: boolean;
};

const SettingsDialog = ({
  slug,
  open,
  onOpenChange,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { data, mutate } = useSWR<ApiResponse<Settings>>(
    open ? `/api/teams/${slug}/documentation/settings` : null,
    fetcher
  );
  const [edits, setEdits] = useState<Partial<Settings>>({});
  const form: Settings | null = data?.data ? { ...data.data, ...edits } : null;
  const setForm = (next: Settings) => setEdits(next);

  const save = async () => {
    if (!form) return;
    try {
      await docRequest(slug, '/settings', 'PUT', {
        requireMinorApproval: form.requireMinorApproval,
        segregationOfDuties: form.segregationOfDuties,
        retentionYears: form.retentionYears,
      });
      await mutate();
      toast.success(t('documentation:settings.saved'));
      onOpenChange(false);
    } catch (error) {
      toastError(t, error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:settings.title')}</DialogTitle>
          <DialogDescription>
            {t('documentation:settings.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-4">
          {form && (
            <>
              <fieldset className="space-y-3">
                <legend className="text-[13px] font-medium text-slate-700 dark:text-slate-200 mb-1">
                  {t('documentation:settings.approval-rules')}
                </legend>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="s-minor"
                    checked={form.requireMinorApproval}
                    onCheckedChange={(v) =>
                      setForm({ ...form, requireMinorApproval: v === true })
                    }
                  />
                  <Label htmlFor="s-minor" className="font-normal leading-snug">
                    {t('documentation:settings.require-minor-approval')}
                  </Label>
                </div>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="s-sod"
                    checked={form.segregationOfDuties}
                    onCheckedChange={(v) =>
                      setForm({ ...form, segregationOfDuties: v === true })
                    }
                  />
                  <Label htmlFor="s-sod" className="font-normal leading-snug">
                    {t('documentation:settings.segregation')}
                  </Label>
                </div>
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="s-retention">
                  {t('documentation:settings.retention')}
                </Label>
                <Input
                  id="s-retention"
                  type="number"
                  min={0}
                  max={30}
                  value={form.retentionYears}
                  onChange={(e) =>
                    setForm({ ...form, retentionYears: Number(e.target.value) })
                  }
                />
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  {t('documentation:settings.retention-help')}
                </p>
              </div>
              {form.sharingEnabled === false && (
                <p
                  role="status"
                  className="text-[12px] text-amber-700 dark:text-amber-400"
                >
                  {t('documentation:sharing.disabled-no-email')}
                </p>
              )}
            </>
          )}
        </div>
        <DialogFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:close')}
          </Button>
          <Button onClick={save} disabled={!form}>
            {t('common:save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SettingsDialog;
