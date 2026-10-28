import { useMemo, useState } from 'react';
import { useTranslation } from 'next-i18next';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import type { RevisionDiff } from '@/lib/documentation/diff';
import type { ApiResponse } from 'types';
import type { DocumentationRevisionSummary } from 'types/documentation';
import DiffView from './DiffView';
import { StatusBadge } from './badges';
import { formatDateTime, versionLabel } from './utils';

const Picker = ({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
}) => (
  <div className="min-w-0 flex-1">
    <label
      htmlFor={id}
      className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-300"
    >
      {label}
    </label>
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[13px]"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  </div>
);

/** History tab: change log table plus a from/to revision diff. */
const HistoryPanel = ({
  slug,
  docId,
  revisions,
}: {
  slug: string;
  docId: string;
  revisions: DocumentationRevisionSummary[];
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const [from, setFrom] = useState<string>('');
  const [to, setTo] = useState<string>('');

  const effectiveTo = to || revisions[0]?.id || '';
  const effectiveFrom = from || revisions[1]?.id || '';
  const url =
    effectiveFrom && effectiveTo && effectiveFrom !== effectiveTo
      ? `/api/teams/${slug}/documentation/${docId}/diff?from=${effectiveFrom}&to=${effectiveTo}`
      : null;
  const { data } = useSWR<ApiResponse<{ diff: RevisionDiff }>>(url, fetcher);
  const options = useMemo(
    () =>
      revisions.map((r) => ({
        id: r.id,
        label: `${versionLabel(r.versionNumber)} — ${t(`documentation:revision-status.${r.status}`)}`,
      })),
    [revisions, t]
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
          <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
            {t('documentation:history.compare')}
          </h2>
        </div>
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-3">
            <Picker
              id="diff-from"
              label={t('documentation:history.from')}
              value={effectiveFrom}
              onChange={setFrom}
              options={options}
            />
            <Picker
              id="diff-to"
              label={t('documentation:history.to')}
              value={effectiveTo}
              onChange={setTo}
              options={options}
            />
          </div>
          {revisions.length < 2 ? (
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {t('documentation:history.need-two')}
            </p>
          ) : data?.data ? (
            <div className="space-y-4">
              <div>
                <h3 className="mb-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
                  {t('documentation:field.title')}
                </h3>
                <DiffView
                  diff={data.data.diff.title}
                  label={t('documentation:field.title')}
                />
              </div>
              <div>
                <h3 className="mb-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
                  {t('documentation:field.content')}
                </h3>
                <DiffView
                  diff={data.data.diff.content}
                  label={t('documentation:field.content')}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <caption className="sr-only">
              {t('documentation:history.title')}
            </caption>
            <thead className="bg-slate-50 dark:bg-slate-900">
              <tr>
                {['version', 'status', 'author', 'date', 'changelog'].map(
                  (c) => (
                    <th
                      key={c}
                      scope="col"
                      className="px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide"
                    >
                      {t(`documentation:column.${c}`)}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {revisions.map((r) => (
                <tr
                  key={r.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-700/40"
                >
                  <td className="px-1.5 py-2 text-[12px] whitespace-nowrap text-slate-900 dark:text-slate-100">
                    {versionLabel(r.versionNumber)} ·{' '}
                    {t(`documentation:kind.${r.kind}`)}
                  </td>
                  <td className="px-1.5 py-2">
                    <StatusBadge value={r.status} kind="revision" />
                  </td>
                  <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300">
                    {r.createdByName ?? '—'}
                  </td>
                  <td className="px-1.5 py-2 text-[12px] whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {formatDateTime(
                      r.publishedAt ?? r.createdAt,
                      i18n.language
                    )}
                  </td>
                  <td className="px-1.5 py-2 text-[12px] text-slate-600 dark:text-slate-300 min-w-[12rem]">
                    {r.changelog || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default HistoryPanel;
