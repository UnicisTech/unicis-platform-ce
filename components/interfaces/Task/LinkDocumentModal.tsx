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
import {
  mutateDocumentation,
  useDocumentationList,
} from '@/hooks/useDocumentation';
import { toastError } from '@/components/documentation/utils';
import CreateDocumentationModal from '@/components/documentation/CreateDocumentationModal';

type Props = {
  slug: string;
  taskNumber: number;
  linkedDocIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  createOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
};

/** Multi-select; options read "title (type, vN)"; "Create & Link" opens the wizard. */
const LinkDocumentModal = ({
  slug,
  taskNumber,
  linkedDocIds,
  open,
  onOpenChange,
  createOpen,
  onCreateOpenChange,
}: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { list } = useDocumentationList(open ? slug : undefined, {});
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const options = useMemo(
    () =>
      (list?.items ?? [])
        .filter((d) => d.status !== 'ARCHIVED' && !linkedDocIds.includes(d.id))
        .map((d) => ({
          value: d.id,
          label: `${d.title} (${t(`documentation:type.${d.type}`)}, v${d.version})`,
        })),
    [list, linkedDocIds, t]
  );

  const link = async (docIds: string[]) => {
    const response = await fetch(
      `/api/teams/${slug}/tasks/${taskNumber}/documentation`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docIds }),
      }
    );
    const json = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(json?.error?.message), {
        code: json?.error?.code,
      });
    await mutateDocumentation(slug);
    return json.data as { created: number; skipped: number };
  };

  const submit = async () => {
    setBusy(true);
    try {
      const r = await link(selected);
      toast.success(
        t('documentation:linking.result', {
          created: r.created,
          skipped: r.skipped,
        })
      );
      setSelected([]);
      onOpenChange(false);
    } catch (error) {
      toastError(t, error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>
              {t('documentation:linking.link-document')}
            </DialogTitle>
            <DialogDescription>
              {t('documentation:linking.link-document-description')}
            </DialogDescription>
          </DialogHeader>
          <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-1.5">
            <Label>{t('documentation:linking.documents')}</Label>
            <MultiSelect
              key={open ? 'open' : 'closed'}
              options={options}
              defaultValue={[]}
              onValueChange={setSelected}
              maxCount={2}
              modalPopover
              placeholder={t('documentation:linking.select-documents')}
            />
          </div>
          <DialogFooter className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common:cancel')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                onCreateOpenChange(true);
              }}
            >
              {t('documentation:linking.create-and-link')}
            </Button>
            <Button onClick={submit} disabled={busy || selected.length === 0}>
              {t('documentation:linking.link-n-documents', {
                count: selected.length,
              })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CreateDocumentationModal
        slug={slug}
        open={createOpen}
        onOpenChange={onCreateOpenChange}
        onCreated={async (doc) => {
          try {
            await link([doc.id]);
            toast.success(t('documentation:linking.created-and-linked'));
          } catch (error) {
            toastError(t, error);
          }
        }}
      />
    </>
  );
};

export default LinkDocumentModal;
