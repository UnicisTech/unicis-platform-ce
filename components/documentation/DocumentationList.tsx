import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { Plus, Settings2 } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { ModuleEmptyState } from '@/components/shared/ModuleEmptyState';
import PolicyHubIcon from './PolicyHubIcon';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/ui/select';
import useCanAccess from 'hooks/useCanAccess';
import useTeamMembers from 'hooks/useTeamMembers';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';
import { hasFeatureTier } from '@/lib/licensing/features';
import { useDocumentationList } from '@/hooks/useDocumentation';
import {
  DOCUMENTATION_CLASSIFICATIONS,
  DOCUMENTATION_TYPES,
  PAGE_SIZE,
} from '@/lib/documentation/constants';
import { ClassificationBadge, StatusBadge, TypeLabel } from './badges';
import CreateDocumentationModal from './CreateDocumentationModal';
import SettingsDialog from './SettingsDialog';
import { formatDate, versionLabel } from './utils';
import { cn } from '@/components/shadcn/lib/utils';

const ALL = 'all';
const th =
  'px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide';

const FilterSelect = ({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className="h-8 w-[9.5rem] text-[12px]" aria-label={label}>
      <SelectValue placeholder={label} />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value={ALL}>{label}</SelectItem>
      {options.map((o) => (
        <SelectItem key={o.value} value={o.value}>
          {o.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const DocumentationList = ({
  slug,
  teamId,
}: {
  slug: string;
  teamId: string;
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const router = useRouter();
  const { canAccess } = useCanAccess(slug, 30_000);
  const entitlement = useTeamEntitlement(teamId, slug);
  const licensed = hasFeatureTier(entitlement.tier, 'policyHub');
  const canCreate = licensed && canAccess('documentation', ['create']);
  const canUpdate = licensed && canAccess('documentation', ['update']);
  const [filters, setFilters] = useState({
    search: '',
    type: ALL,
    classification: ALL,
    status: ALL,
    ownerId: ALL,
    overdue: false,
  });
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { members } = useTeamMembers(slug);

  const { list, isLoading } = useDocumentationList(slug, {
    page,
    search: filters.search,
    type: filters.type === ALL ? undefined : filters.type,
    classification:
      filters.classification === ALL ? undefined : filters.classification,
    status: filters.status === ALL ? undefined : filters.status,
    ownerId: filters.ownerId === ALL ? undefined : filters.ownerId,
    overdue: filters.overdue,
  });

  const set = (patch: Partial<typeof filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const totalPages = Math.max(1, Math.ceil((list?.total ?? 0) / PAGE_SIZE));
  const hasFilters = Object.values(filters).some((v) => v && v !== ALL);

  return (
    <>
      {!entitlement.isLoading && !licensed && (
        <p role="status" className="mb-4 rounded-lg border px-3 py-2 text-sm">
          {t('documentation:license-read-only')}
        </p>
      )}
      <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <Input
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder={t('documentation:search-placeholder')}
            aria-label={t('documentation:search-placeholder')}
            className="h-8 w-52 text-[12px]"
          />
          <FilterSelect
            label={t('documentation:field.type')}
            value={filters.type}
            onChange={(type) => set({ type })}
            options={DOCUMENTATION_TYPES.map((v) => ({
              value: v,
              label: t(`documentation:type.${v}`),
            }))}
          />
          <FilterSelect
            label={t('documentation:field.classification')}
            value={filters.classification}
            onChange={(classification) => set({ classification })}
            options={DOCUMENTATION_CLASSIFICATIONS.map((v) => ({
              value: v,
              label: t(`documentation:classification.${v}`),
            }))}
          />
          <FilterSelect
            label={t('documentation:field.status')}
            value={filters.status}
            onChange={(status) => set({ status })}
            options={['DRAFT', 'PUBLISHED', 'ARCHIVED'].map((v) => ({
              value: v,
              label: t(`documentation:status.${v}`),
            }))}
          />
          <FilterSelect
            label={t('documentation:field.owner')}
            value={filters.ownerId}
            onChange={(ownerId) => set({ ownerId })}
            options={(members ?? []).map((m) => ({
              value: m.user.id,
              label: m.user.name,
            }))}
          />
          <Button
            variant={filters.overdue ? 'default' : 'outline'}
            size="sm"
            aria-pressed={filters.overdue}
            onClick={() => set({ overdue: !filters.overdue })}
          >
            {t('documentation:overdue-reviews')}
            {list && list.overdueCount > 0 ? ` (${list.overdueCount})` : ''}
          </Button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canUpdate && (
            <Button
              variant="outline"
              size="icon"
              aria-label={t('documentation:settings.title')}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:create-document')}
            </Button>
          )}
        </div>
      </div>

      {!isLoading && list && list.total === 0 && !hasFilters ? (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
          <ModuleEmptyState
            icon={PolicyHubIcon}
            title={t('documentation:empty.title')}
            description={t('documentation:empty.description')}
            ctaLabel={
              canCreate ? t('documentation:create-document') : undefined
            }
            onCta={canCreate ? () => setCreateOpen(true) : undefined}
          />
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <caption className="sr-only">
                {t('documentation:module-name')}
              </caption>
              <thead className="bg-slate-50 dark:bg-slate-900">
                <tr>
                  {[
                    'title',
                    'type',
                    'classification',
                    'status',
                    'version',
                    'owner',
                    'review-date',
                    'linked-tasks',
                    'updated',
                  ].map((c) => (
                    <th key={c} scope="col" className={th}>
                      {t(`documentation:column.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {(list?.items ?? []).map((d) => (
                  <tr
                    key={d.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors cursor-pointer"
                    onClick={() =>
                      router.push(`/teams/${slug}/documentation/${d.id}`)
                    }
                  >
                    <td className="px-1.5 py-2 text-[13px] font-medium text-slate-900 dark:text-slate-100 max-w-[18rem]">
                      <Link
                        href={`/teams/${slug}/documentation/${d.id}`}
                        className="block truncate hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {d.title}
                      </Link>
                      {d.openRevisionStatus &&
                        d.openRevisionStatus !== 'PUBLISHED' && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t(
                              `documentation:revision-status.${d.openRevisionStatus}`
                            )}
                          </span>
                        )}
                    </td>
                    <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300">
                      <TypeLabel value={d.type} />
                    </td>
                    <td className="px-1.5 py-2">
                      <ClassificationBadge value={d.classification} />
                    </td>
                    <td className="px-1.5 py-2">
                      <StatusBadge value={d.status} />
                    </td>
                    <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300">
                      {versionLabel(d.version)}
                    </td>
                    <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300">
                      {d.ownerName ?? '—'}
                    </td>
                    <td
                      className={cn(
                        'px-1.5 py-2 text-[12px] whitespace-nowrap',
                        d.reviewOverdue
                          ? 'text-red-700 dark:text-red-400 font-medium'
                          : 'text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {formatDate(d.reviewDate, i18n.language)}
                      {d.reviewOverdue && (
                        <span className="ml-1">
                          ({t('documentation:overdue')})
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300">
                      {d.linkedTaskCount}
                    </td>
                    <td className="px-1.5 py-2 text-[12px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDate(d.updatedAt, i18n.language)}
                    </td>
                  </tr>
                ))}
                {list && list.items.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400"
                    >
                      {t('documentation:no-results')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <nav
              aria-label={t('documentation:pagination')}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-700 px-3 py-2"
            >
              <span className="text-[12px] text-slate-500 dark:text-slate-400">
                {t('documentation:page-of', { page, total: totalPages })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  {t('documentation:previous')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  {t('common:next')}
                </Button>
              </div>
            </nav>
          )}
        </div>
      )}

      <CreateDocumentationModal
        slug={slug}
        open={canCreate && createOpen}
        onOpenChange={setCreateOpen}
        defaultLanguage={
          ['en', 'fr', 'de', 'es', 'it', 'ja', 'pt'].includes(i18n.language)
            ? i18n.language
            : 'en'
        }
        onCreated={(doc) =>
          router.push(`/teams/${slug}/documentation/${doc.id}`)
        }
      />
      <SettingsDialog
        slug={slug}
        open={canUpdate && settingsOpen}
        onOpenChange={setSettingsOpen}
      />
    </>
  );
};

export default DocumentationList;
