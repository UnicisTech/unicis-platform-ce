import { useTranslation } from 'next-i18next';
import { cn } from '@/components/shadcn/lib/utils';
import { groupOfRevision } from '@/lib/documentation/lifecycle';
import type { DocumentationRevisionSummary } from 'types/documentation';
import { StatusBadge } from './badges';
import { formatDate } from './utils';

type Props = {
  revisions: DocumentationRevisionSummary[];
  selectedId?: string;
  onSelect: (id: string) => void;
  /** `select`: compact selector only, `list`: grouped list only (lg+). */
  variant?: 'select' | 'list' | 'both';
};

const GROUPS = ['published', 'in_review', 'drafts'] as const;

/** Grouped so draft saves never bury published versions (spec 5.5). */
const HistorySidebar = ({
  revisions,
  selectedId,
  onSelect,
  variant = 'both',
}: Props) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const label = (r: DocumentationRevisionSummary) =>
    `v${r.versionNumber} · ${t(`documentation:kind.${r.kind}`)}`;

  return (
    <>
      {/* Below lg: a selector instead of the sidebar */}
      <div className={variant === 'list' ? 'hidden' : 'lg:hidden'}>
        <label
          htmlFor="revision-select"
          className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-300"
        >
          {t('documentation:history.revision')}
        </label>
        <select
          id="revision-select"
          value={selectedId ?? ''}
          onChange={(e) => onSelect(e.target.value)}
          className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[13px] text-slate-900 dark:text-slate-100"
        >
          {revisions.map((r) => (
            <option key={r.id} value={r.id}>
              {label(r)} — {t(`documentation:revision-status.${r.status}`)}
            </option>
          ))}
        </select>
      </div>

      <nav
        aria-label={t('documentation:history.title')}
        className={
          variant === 'select' ? 'hidden' : 'hidden lg:block space-y-3'
        }
      >
        {GROUPS.map((group) => {
          const items = revisions.filter((r) => groupOfRevision(r) === group);
          if (!items.length) return null;
          return (
            <div key={group}>
              <h3 className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {t(`documentation:history.group.${group}`)}
              </h3>
              <ul className="space-y-1">
                {items.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(r.id)}
                      aria-current={r.id === selectedId ? 'true' : undefined}
                      className={cn(
                        'w-full rounded-md border px-2 py-1.5 text-left text-[12px] transition-colors',
                        r.id === selectedId
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-700/40'
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {label(r)}
                        </span>
                        <StatusBadge value={r.status} kind="revision" />
                      </span>
                      <span className="block truncate text-slate-500 dark:text-slate-400">
                        {r.createdByName ?? '—'} ·{' '}
                        {formatDate(
                          r.publishedAt ?? r.createdAt,
                          i18n.language
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </>
  );
};

export default HistorySidebar;
