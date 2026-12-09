import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { Lock, Plus, Unlink } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import useCanAccess from 'hooks/useCanAccess';
import useTeam from '@/hooks/useTeam';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';
import { hasFeatureTier } from '@/lib/licensing/features';
import {
  mutateDocumentation,
  useTaskDocuments,
} from '@/hooks/useDocumentation';
import {
  ClassificationBadge,
  StatusBadge,
} from '@/components/documentation/badges';
import { toastError, versionLabel } from '@/components/documentation/utils';
import LinkDocumentModal from './LinkDocumentModal';

/** "Linked Documents" subsection of the task Attachments tab (spec 6, 12). */
const LinkedDocumentsSection = ({
  slug,
  taskNumber,
}: {
  slug: string;
  taskNumber: number;
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { canAccess } = useCanAccess(slug);
  const { team } = useTeam(slug);
  const { tier } = useTeamEntitlement(team?.id, slug);
  const { links } = useTaskDocuments(slug, taskNumber);
  const [linkOpen, setLinkOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  if (!canAccess('documentation', ['read'])) return null;
  const canLink =
    canAccess('task', ['update']) && hasFeatureTier(tier, 'policyHub');

  const unlink = async (docId: string) => {
    try {
      const response = await fetch(
        `/api/teams/${slug}/tasks/${taskNumber}/documentation`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ docId }),
        }
      );
      const json = await response.json();
      if (!response.ok)
        throw Object.assign(new Error(json?.error?.message), {
          code: json?.error?.code,
        });
      toast.success(t('documentation:linking.unlinked'));
      await mutateDocumentation(slug);
    } catch (error) {
      toastError(t, error);
    }
  };

  return (
    <section
      aria-labelledby="linked-documents-heading"
      className="mt-4 border-t border-slate-100 dark:border-slate-700 pt-4"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3
          id="linked-documents-heading"
          className="text-[13px] font-semibold text-slate-800 dark:text-slate-100"
        >
          {t('documentation:linking.linked-documents')}
        </h3>
        {canLink && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setLinkOpen(true)}
            >
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:linking.link-document')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCreateOpen(true)}
            >
              {t('documentation:linking.create-and-link')}
            </Button>
          </div>
        )}
      </div>
      {links.length === 0 ? (
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          {t('documentation:linking.none-for-task')}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {links.map((l) => (
            <li
              key={`${l.documentation.id}-${l.linkType}`}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="min-w-0 flex flex-wrap items-center gap-2">
                <Link
                  href={`/teams/${slug}/documentation/${l.documentation.id}`}
                  className="min-w-0 truncate text-[13px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  {l.documentation.title}
                  <span className="sr-only">
                    {' '}
                    {t('documentation:linking.open')}
                  </span>
                </Link>
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  {versionLabel(l.documentation.version)}
                </span>
                <StatusBadge value={l.documentation.status} />
                <ClassificationBadge value={l.documentation.classification} />
              </div>
              {l.linkType === 'REFERENCE' ? (
                canLink && (
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t('documentation:linking.unlink-document', {
                      title: l.documentation.title,
                    })}
                    onClick={() => unlink(l.documentation.id)}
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
            </li>
          ))}
        </ul>
      )}
      <LinkDocumentModal
        slug={slug}
        taskNumber={taskNumber}
        linkedDocIds={links.map((l) => l.documentation.id)}
        open={canLink && linkOpen}
        onOpenChange={setLinkOpen}
        createOpen={canLink && createOpen}
        onCreateOpenChange={setCreateOpen}
      />
    </section>
  );
};

export default LinkedDocumentsSection;
