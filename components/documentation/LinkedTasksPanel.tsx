import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { Lock, Plus, Unlink } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import useCanAccess from 'hooks/useCanAccess';
import {
  docRequest,
  mutateDocumentation,
  useDocumentTasks,
} from '@/hooks/useDocumentation';
import type { DocumentationDetails } from 'types/documentation';
import LinkTasksDialog from './LinkTasksDialog';
import { formatDate, toastError } from './utils';

const th =
  'px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide';

const LinkedTasksPanel = ({
  slug,
  doc,
}: {
  slug: string;
  doc: DocumentationDetails;
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const { links } = useDocumentTasks(slug, doc.id);
  const { canAccess } = useCanAccess(slug);
  const [dialogOpen, setDialogOpen] = useState(false);
  const canLink =
    doc.viewer.canUsePaidFeatures &&
    canAccess('task', ['update']) &&
    doc.status !== 'ARCHIVED';

  const unlink = async (taskNumber: number) => {
    try {
      await docRequest(slug, `/${doc.id}/tasks`, 'DELETE', { taskNumber });
      toast.success(t('documentation:linking.unlinked'));
      await mutateDocumentation(slug, doc.id);
    } catch (error) {
      toastError(t, error);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
        <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
          {t('documentation:linking.title')}
        </h2>
        {canLink && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:linking.link-tasks')}
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/teams/${slug}/tasks?createFor=${doc.id}`}>
                {t('documentation:linking.create-task')}
              </Link>
            </Button>
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <caption className="sr-only">
            {t('documentation:linking.title')}
          </caption>
          <thead>
            <tr>
              {['task', 'title', 'status', 'due-date', 'link-type'].map((c) => (
                <th key={c} scope="col" className={th}>
                  {t(`documentation:column.${c}`)}
                </th>
              ))}
              <th scope="col" className={th}>
                <span className="sr-only">
                  {t('documentation:column.actions')}
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {links.map((l) => (
              <tr
                key={`${l.task.id}-${l.linkType}`}
                className="hover:bg-slate-50 dark:hover:bg-slate-700/40"
              >
                <td className="px-1.5 py-2 text-[12px] whitespace-nowrap">
                  <Link
                    className="text-blue-700 dark:text-blue-400 hover:underline"
                    href={`/teams/${slug}/tasks/${l.task.taskNumber}`}
                  >
                    #{l.task.taskNumber}
                  </Link>
                </td>
                <td className="px-1.5 py-2 text-[13px] max-w-[18rem] truncate">
                  {l.task.title}
                </td>
                <td className="px-1.5 py-2 text-[12px]">{l.task.status}</td>
                <td className="px-1.5 py-2 text-[12px] whitespace-nowrap">
                  {formatDate(l.task.duedate, i18n.language)}
                </td>
                <td className="px-1.5 py-2 text-[12px]">
                  {t(`documentation:linking.type-${l.linkType}`)}
                </td>
                <td className="px-1.5 py-2">
                  {l.linkType === 'REFERENCE' ? (
                    canLink && (
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={t('documentation:linking.unlink-task', {
                          task: `#${l.task.taskNumber}`,
                        })}
                        onClick={() => unlink(l.task.taskNumber)}
                      >
                        <Unlink className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )
                  ) : (
                    <span title={t('documentation:linking.system-link')}>
                      <Lock
                        className="h-4 w-4 text-slate-500 dark:text-slate-400"
                        aria-hidden="true"
                      />
                      <span className="sr-only">
                        {t('documentation:linking.system-link')}
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {links.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400"
                >
                  {t('documentation:linking.none')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <LinkTasksDialog
        slug={slug}
        docId={doc.id}
        linkedTaskNumbers={links.map((l) => l.task.taskNumber)}
        open={canLink && dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
};

export default LinkedTasksPanel;
