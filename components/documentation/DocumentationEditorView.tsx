import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';
import { hasFeatureTier } from '@/lib/licensing/features';
import { Button } from '@/components/shadcn/ui/button';
import { Checkbox } from '@/components/shadcn/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/ui/select';
import ConfirmationDialog from '@/components/shared/ConfirmationDialog';
import { MarkdownPreview } from '@/components/shared/uiw/Markdown';
import useTeamMembers from 'hooks/useTeamMembers';
import {
  docRequest,
  mutateDocumentation,
  useDocumentationDetails,
  useRevision,
  useRevisions,
} from '@/hooks/useDocumentation';
import {
  DOCUMENTATION_CLASSIFICATIONS,
  DOCUMENTATION_TYPES,
} from '@/lib/documentation/constants';
import type { ApiResponse } from 'types';
import AcknowledgementsPanel from './AcknowledgementsPanel';
import ApprovalsPanel, { RequestApprovalDialog } from './ApprovalsPanel';
import DocumentationEditor from './DocumentationEditor';
import HistoryPanel from './HistoryPanel';
import HistorySidebar from './HistorySidebar';
import LinkedTasksPanel from './LinkedTasksPanel';
import SharingPanel from './SharingPanel';
import { ClassificationBadge, StatusBadge } from './badges';
import { formatDate, toastError, versionLabel } from './utils';
import { cn } from '@/components/shadcn/lib/utils';

const card =
  'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden';
const cardHead =
  'px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900';
const cardTitle =
  'text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide';

type TabKey =
  | 'content'
  | 'history'
  | 'approvals'
  | 'linked-tasks'
  | 'sharing'
  | 'acknowledgements';

const EXPORT_FORMATS = ['pdf', 'docx', 'odt', 'md', 'html'] as const;

const DocumentationEditorView = ({
  slug,
  docId,
  teamId,
}: {
  slug: string;
  docId: string;
  teamId: string;
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const router = useRouter();
  const {
    doc: storedDoc,
    isLoading,
    error,
  } = useDocumentationDetails(slug, docId);
  const entitlement = useTeamEntitlement(teamId, slug);
  const licensed = hasFeatureTier(entitlement.tier, 'policyHub');
  const doc =
    storedDoc && !licensed
      ? {
          ...storedDoc,
          viewer: {
            ...storedDoc.viewer,
            canUsePaidFeatures: false,
            canEdit: false,
            canShare: false,
            canAcknowledge: false,
          },
        }
      : storedDoc;
  const { revisions } = useRevisions(slug, docId);
  const { members } = useTeamMembers(slug);
  const { data: settingsData } = useSWR<
    ApiResponse<{ requireMinorApproval: boolean }>
  >(
    doc?.viewer.canEdit ? `/api/teams/${slug}/documentation/settings` : null,
    fetcher
  );

  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [editing, setEditing] = useState(false);
  const [format, setFormat] = useState<(typeof EXPORT_FORMATS)[number]>('pdf');
  const [requestOpen, setRequestOpen] = useState(false);
  const [confirm, setConfirm] = useState<
    null | 'publish' | 'archive' | 'delete'
  >(null);
  const [consent, setConsent] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const tabs: { key: TabKey; label: string }[] = useMemo(() => {
    const list: { key: TabKey; label: string }[] = [
      { key: 'content', label: t('documentation:tab.content') },
      { key: 'history', label: t('documentation:tab.history') },
      { key: 'approvals', label: t('documentation:tab.approvals') },
      { key: 'linked-tasks', label: t('documentation:tab.linked-tasks') },
    ];
    if (doc?.viewer.canViewSharing)
      list.push({ key: 'sharing', label: t('documentation:tab.sharing') });
    if (doc?.viewer.canViewAcknowledgements)
      list.push({
        key: 'acknowledgements',
        label: t('documentation:tab.acknowledgements'),
      });
    return list;
  }, [t, doc?.viewer.canViewSharing, doc?.viewer.canViewAcknowledgements]);

  const queryTab = router.query.tab as TabKey | undefined;
  const tab: TabKey = tabs.some((x) => x.key === queryTab)
    ? (queryTab as TabKey)
    : 'content';
  const setTab = (key: TabKey) =>
    router.replace(
      { pathname: router.pathname, query: { ...router.query, tab: key } },
      undefined,
      { shallow: true }
    );

  const currentId = selectedId ?? doc?.currentRevision?.id;
  const { revision: fetched } = useRevision(
    slug,
    docId,
    currentId && currentId !== doc?.currentRevision?.id ? currentId : undefined
  );
  const revision =
    currentId === doc?.currentRevision?.id ? doc?.currentRevision : fetched;

  if (isLoading)
    return (
      <p
        role="status"
        className="text-[13px] text-slate-500 dark:text-slate-400"
      >
        {t('common:loading')}
      </p>
    );
  if (error || !doc)
    return (
      <p role="alert" className="text-[13px] text-red-600 dark:text-red-400">
        {t('documentation:errors.DOCUMENT_NOT_FOUND')}
      </p>
    );

  const open = doc.openRevision;
  const editorBase =
    open && ['DRAFT', 'CHANGE_REQUESTED'].includes(open.status)
      ? open
      : doc.publishedRevision;
  const isOpenSelected = !!revision && revision.id === open?.id;
  const isPublishedSelected = revision?.status === 'PUBLISHED';
  const minorDirect = !settingsData?.data?.requireMinorApproval;

  const canEditNow =
    doc.viewer.canEdit &&
    !!editorBase &&
    ((isPublishedSelected && !open) ||
      (isOpenSelected &&
        ['DRAFT', 'CHANGE_REQUESTED'].includes(revision?.status ?? '')));
  const canRequest =
    doc.viewer.canEdit && isOpenSelected && revision?.status === 'DRAFT';
  const canPublish =
    doc.viewer.canEdit &&
    isOpenSelected &&
    (revision?.status === 'VALIDATED' ||
      (revision?.status === 'DRAFT' &&
        revision.kind === 'MINOR' &&
        minorDirect));
  const canDelete =
    doc.viewer.canEdit &&
    doc.status === 'DRAFT' &&
    revisions.every((r) => !r.publishedAt);
  const ownerOptions = (members ?? []).map((m) => ({
    value: m.user.id,
    label: m.user.name,
  }));

  const patch = async (body: Record<string, unknown>) => {
    try {
      await docRequest(slug, `/${doc.id}`, 'PUT', body);
      await mutateDocumentation(slug, doc.id);
    } catch (e) {
      toastError(t, e);
    }
  };

  const run = async (fn: () => Promise<unknown>, success: string) => {
    try {
      await fn();
      toast.success(success);
      await mutateDocumentation(slug, doc.id);
    } catch (e) {
      toastError(t, e);
    }
  };

  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const target = tabs[e.key === 'Home' ? 0 : tabs.length - 1];
      setTab(target.key);
      tabRefs.current[target.key]?.focus();
    } else if (move) {
      e.preventDefault();
      const target = tabs[(index + move + tabs.length) % tabs.length];
      setTab(target.key);
      tabRefs.current[target.key]?.focus();
    }
  };

  const showAckBanner =
    doc.viewer.canAcknowledge &&
    doc.status === 'PUBLISHED' &&
    !doc.viewer.hasAcknowledgedCurrent &&
    !!doc.publishedRevision;

  return (
    <div className="space-y-3">
      {!entitlement.isLoading && !doc.viewer.canUsePaidFeatures && (
        <p role="status" className="rounded-lg border px-3 py-2 text-sm">
          {t('documentation:license-read-only')}
        </p>
      )}
      {doc.viewer.acknowledgementApplies &&
        doc.viewer.canUsePaidFeatures &&
        !doc.viewer.canAcknowledge &&
        doc.status === 'PUBLISHED' && (
          <p
            role="note"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-3 text-[13px] text-slate-600 dark:text-slate-300"
          >
            {t('documentation:ack.auditor-note')}
          </p>
        )}
      {showAckBanner && doc.publishedRevision && (
        <section
          role="region"
          aria-label={t('documentation:ack.banner-label')}
          className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4"
        >
          <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
            {t('documentation:ack.banner', {
              title: doc.publishedRevision.title,
              version: doc.publishedRevision.versionNumber,
            })}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id="ack-consent"
                checked={consent}
                onCheckedChange={(v) => setConsent(v === true)}
              />
              <label
                htmlFor="ack-consent"
                className="text-[13px] text-slate-700 dark:text-slate-200"
              >
                {t('documentation:ack.consent', {
                  title: doc.publishedRevision.title,
                  version: doc.publishedRevision.versionNumber,
                })}
              </label>
            </div>
            <Button
              size="sm"
              disabled={!consent}
              onClick={() =>
                run(
                  () =>
                    docRequest(slug, `/${doc.id}/acknowledgements`, 'POST', {
                      locale: i18n.language,
                    }),
                  t('documentation:ack.thanks')
                )
              }
            >
              {t('documentation:ack.acknowledge')}
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">
            {t('documentation:ack.not-a-signature')}
          </p>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
        <div className="min-w-0 space-y-3 order-1">
          <div className="lg:hidden">
            <HistorySidebar
              variant="select"
              revisions={revisions}
              selectedId={currentId}
              onSelect={(id) => {
                setSelectedId(id);
                setTab('content');
              }}
            />
          </div>
          <div
            className="flex flex-wrap gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-[3px]"
            role="tablist"
            aria-label={t('documentation:module-name')}
          >
            {tabs.map((x, i) => (
              <button
                key={x.key}
                ref={(el) => {
                  tabRefs.current[x.key] = el;
                }}
                role="tab"
                id={`tab-${x.key}`}
                aria-selected={tab === x.key}
                aria-controls={`panel-${x.key}`}
                tabIndex={tab === x.key ? 0 : -1}
                onClick={() => setTab(x.key)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cn(
                  'px-3 py-[6px] text-[12px] font-medium rounded-md whitespace-nowrap',
                  tab === x.key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border border-transparent'
                )}
              >
                {x.label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
          >
            {tab === 'content' &&
              (editing && doc.viewer.canEdit && editorBase ? (
                <DocumentationEditor
                  slug={slug}
                  doc={doc}
                  base={editorBase}
                  onClose={() => setEditing(false)}
                />
              ) : (
                <div className={card}>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                    <h2 className={cardTitle}>
                      {revision
                        ? `${revision.title} · v${revision.versionNumber}`
                        : doc.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      {revision && (
                        <StatusBadge value={revision.status} kind="revision" />
                      )}
                      {canEditNow && (
                        <Button size="sm" onClick={() => setEditing(true)}>
                          {t('documentation:edit')}
                        </Button>
                      )}
                      {canRequest && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRequestOpen(true)}
                        >
                          {t('documentation:approvals.request')}
                        </Button>
                      )}
                      {canPublish && (
                        <Button size="sm" onClick={() => setConfirm('publish')}>
                          {t('documentation:publish')}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="p-4">
                    {revision?.status === 'CHANGE_REQUESTED' && (
                      <p
                        role="status"
                        className="mb-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-2 text-[13px] text-red-800 dark:text-red-300"
                      >
                        {t('documentation:approvals.changes-requested-banner')}
                      </p>
                    )}
                    {revision ? (
                      <>
                        <div className="[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_li]:my-0.5">
                          <MarkdownPreview
                            source={
                              revision.content ||
                              `*${t('documentation:editor.empty')}*`
                            }
                          />
                        </div>
                        {revision.attachments.length > 0 && (
                          <div className="mt-4">
                            <h3 className="mb-1 text-[12px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              {t('documentation:editor.files')}
                            </h3>
                            <ul className="space-y-1 text-[13px]">
                              {revision.attachments.map((a) => (
                                <li key={a.id}>
                                  <a
                                    className="underline text-blue-700 dark:text-blue-400"
                                    href={`/api/teams/${slug}/documentation/${doc.id}/revisions/${revision.id}/attachments?id=${a.id}`}
                                  >
                                    {a.filename}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-[13px] text-slate-500 dark:text-slate-400">
                        {t('documentation:no-visible-revision')}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            {tab === 'history' && (
              <HistoryPanel slug={slug} docId={doc.id} revisions={revisions} />
            )}
            {tab === 'approvals' && (
              <ApprovalsPanel
                slug={slug}
                doc={doc}
                revision={revision ?? null}
              />
            )}
            {tab === 'linked-tasks' && (
              <LinkedTasksPanel slug={slug} doc={doc} />
            )}
            {tab === 'sharing' && doc.viewer.canViewSharing && (
              <SharingPanel slug={slug} doc={doc} />
            )}
            {tab === 'acknowledgements' &&
              doc.viewer.canViewAcknowledgements && (
                <AcknowledgementsPanel slug={slug} doc={doc} />
              )}
          </div>
        </div>

        <aside
          className="min-w-0 space-y-3 order-2"
          aria-label={t('documentation:details')}
        >
          <div className={card}>
            <div className={cardHead}>
              <h2 className={cardTitle}>{t('documentation:details')}</h2>
            </div>
            <dl className="p-4 space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={doc.status} />
                <ClassificationBadge value={doc.classification} />
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:field.type')}
                </dt>
                <dd>
                  {doc.viewer.canEdit && doc.status !== 'ARCHIVED' ? (
                    <Select
                      value={doc.type}
                      onValueChange={(v) => patch({ type: v })}
                    >
                      <SelectTrigger
                        className="h-8 text-[12px]"
                        aria-label={t('documentation:field.type')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DOCUMENTATION_TYPES.map((v) => (
                          <SelectItem key={v} value={v}>
                            {t(`documentation:type.${v}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    t(`documentation:type.${doc.type}`)
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:field.classification')}
                </dt>
                <dd>
                  {doc.viewer.canEdit && doc.status !== 'ARCHIVED' ? (
                    <Select
                      value={doc.classification}
                      onValueChange={(v) => patch({ classification: v })}
                    >
                      <SelectTrigger
                        className="h-8 text-[12px]"
                        aria-label={t('documentation:field.classification')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DOCUMENTATION_CLASSIFICATIONS.map((v) => (
                          <SelectItem key={v} value={v}>
                            {t(`documentation:classification.${v}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    t(`documentation:classification.${doc.classification}`)
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:field.owner')}
                </dt>
                <dd>
                  {doc.viewer.canEdit && doc.status !== 'ARCHIVED' ? (
                    <Select
                      value={doc.ownerId ?? undefined}
                      onValueChange={(v) => patch({ ownerId: v })}
                    >
                      <SelectTrigger
                        className="h-8 text-[12px]"
                        aria-label={t('documentation:field.owner')}
                      >
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        {ownerOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    doc.ownerName ?? '—'
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:column.version')}
                </dt>
                <dd>{versionLabel(doc.version)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:field.language')}
                </dt>
                <dd>{doc.language.toUpperCase()}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:column.review-date')}
                </dt>
                <dd
                  className={
                    doc.reviewOverdue
                      ? 'text-red-700 dark:text-red-400 font-medium'
                      : ''
                  }
                >
                  {formatDate(doc.reviewDate, i18n.language)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t('documentation:column.updated')}
                </dt>
                <dd>{formatDate(doc.updatedAt, i18n.language)}</dd>
              </div>
            </dl>
          </div>

          <div className={cn(card, 'hidden lg:block')}>
            <div className={cardHead}>
              <h2 className={cardTitle}>{t('documentation:history.title')}</h2>
            </div>
            <div className="p-3">
              <HistorySidebar
                variant="list"
                revisions={revisions}
                selectedId={currentId}
                onSelect={(id) => {
                  setSelectedId(id);
                  setTab('content');
                }}
              />
            </div>
          </div>

          <div className={card}>
            <div className={cardHead}>
              <h2 className={cardTitle}>{t('documentation:export.title')}</h2>
            </div>
            <div className="p-3 flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="export-format" className="sr-only">
                  {t('documentation:export.format')}
                </label>
                <select
                  id="export-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as typeof format)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[13px]"
                >
                  {EXPORT_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {t(`documentation:export.format-${f}`)}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={!revision}
                asChild={!!revision}
              >
                {revision ? (
                  <a
                    href={`/api/teams/${slug}/documentation/${doc.id}/export?revisionId=${revision.id}&format=${format}`}
                  >
                    {t('documentation:export.download')}
                  </a>
                ) : (
                  <span>{t('documentation:export.download')}</span>
                )}
              </Button>
            </div>
          </div>

          {doc.viewer.canEdit && (
            <div className="flex flex-wrap gap-2">
              {doc.status !== 'ARCHIVED' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirm('archive')}
                >
                  {t('documentation:archive')}
                </Button>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setConfirm('delete')}
                >
                  {t('common:delete')}
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>

      <RequestApprovalDialog
        slug={slug}
        doc={doc}
        revision={open}
        open={doc.viewer.canEdit && requestOpen}
        onOpenChange={setRequestOpen}
      />

      <ConfirmationDialog
        visible={doc.viewer.canEdit && confirm !== null}
        title={confirm ? t(`documentation:confirm.${confirm}-title`) : ''}
        confirmText={
          confirm ? t(`documentation:confirm.${confirm}-action`) : undefined
        }
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const action = confirm;
          setConfirm(null);
          if (action === 'publish' && revision)
            await run(
              () =>
                docRequest(
                  slug,
                  `/${doc.id}/revisions/${revision.id}/publish`,
                  'POST',
                  {}
                ),
              t('documentation:published')
            );
          if (action === 'archive')
            await run(
              () => docRequest(slug, `/${doc.id}/archive`, 'POST', {}),
              t('documentation:archived')
            );
          if (action === 'delete') {
            try {
              await docRequest(slug, `/${doc.id}`, 'DELETE');
              await mutateDocumentation(slug);
              router.push(`/teams/${slug}/documentation`);
            } catch (e) {
              toastError(t, e);
            }
          }
        }}
      >
        {confirm ? t(`documentation:confirm.${confirm}-body`) : ''}
      </ConfirmationDialog>
    </div>
  );
};

export default DocumentationEditorView;
