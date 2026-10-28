import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import { Download } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import { Label } from '@/components/shadcn/ui/label';
import { useAcknowledgements } from '@/hooks/useDocumentation';
import type { DocumentationDetails } from 'types/documentation';
import { ToneBadge } from './badges';
import { formatDateTime, versionLabel } from './utils';

const th =
  'px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide';
const selectCls =
  'h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[13px]';

const AcknowledgementsPanel = ({
  slug,
  doc,
}: {
  slug: string;
  doc: DocumentationDetails;
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [version, setVersion] = useState('');
  const params: Record<string, string> = {};
  if (status) params.status = status;
  if (source) params.source = source;
  if (version) params.version = version;
  const { summary } = useAcknowledgements(
    slug,
    doc.id,
    doc.viewer.canViewAcknowledgements,
    params
  );
  const csvQuery = new URLSearchParams({ ...params, format: 'csv' }).toString();
  const pct =
    summary && summary.total
      ? Math.round((summary.confirmed / summary.total) * 100)
      : 0;

  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    options: { value: string; label: string }[]
  ) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={selectCls}
      >
        <option value="">{t('documentation:ack.all')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
        <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
          {t('documentation:ack.title')}
        </h2>
        <Button size="sm" variant="outline" asChild>
          <a
            href={`/api/teams/${slug}/documentation/${doc.id}/acknowledgements?${csvQuery}`}
          >
            <Download className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('documentation:ack.export-csv')}
          </a>
        </Button>
      </div>
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-3">
          {field(
            'ack-status',
            t('documentation:column.status'),
            status,
            setStatus,
            ['pending', 'confirmed', 'expired'].map((v) => ({
              value: v,
              label: t(`documentation:ack.${v}`),
            }))
          )}
          {field(
            'ack-source',
            t('documentation:column.source'),
            source,
            setSource,
            ['LINK_OPEN', 'LINK_ROSTER', 'IN_APP'].map((v) => ({
              value: v,
              label: t(`documentation:ack.source-${v}`),
            }))
          )}
          {field(
            'ack-version',
            t('documentation:column.version'),
            version,
            setVersion,
            Array.from({ length: doc.version }, (_, i) => ({
              value: String(doc.version - i),
              label: versionLabel(doc.version - i),
            }))
          )}
        </div>
        {summary && (
          <div
            role="img"
            aria-label={t('documentation:ack.progress-label', {
              confirmed: summary.confirmed,
              total: summary.total,
            })}
            className="w-full"
          >
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-green-600"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
              {t('documentation:ack.progress', {
                confirmed: summary.confirmed,
                pending: summary.pending,
              })}
            </p>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <caption className="sr-only">
              {t('documentation:ack.title')}
            </caption>
            <thead>
              <tr>
                {[
                  'name',
                  'email',
                  'version',
                  'source',
                  'requested',
                  'confirmed',
                  'ip',
                ].map((c) => (
                  <th key={c} scope="col" className={th}>
                    {t(`documentation:column.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {(summary?.items ?? []).map((a) => (
                <tr
                  key={a.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-700/40"
                >
                  <td className="px-1.5 py-1.5 text-[13px]">{a.name}</td>
                  <td className="px-1.5 py-1.5 text-[12px] text-slate-600 dark:text-slate-300">
                    {a.email}
                  </td>
                  <td className="px-1.5 py-1.5 text-[12px]">
                    {versionLabel(a.versionNumber)}
                  </td>
                  <td className="px-1.5 py-1.5 text-[12px]">
                    {t(`documentation:ack.source-${a.source}`)}
                  </td>
                  <td className="px-1.5 py-1.5 text-[12px] whitespace-nowrap">
                    {formatDateTime(a.requestedAt, i18n.language)}
                  </td>
                  <td className="px-1.5 py-1.5 text-[12px] whitespace-nowrap">
                    {a.confirmedAt ? (
                      formatDateTime(a.confirmedAt, i18n.language)
                    ) : (
                      <ToneBadge tone="amber">
                        {t('documentation:ack.pending')}
                      </ToneBadge>
                    )}
                  </td>
                  <td className="px-1.5 py-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                    {a.ip ?? '—'}
                  </td>
                </tr>
              ))}
              {summary && summary.items.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400"
                  >
                    {t('documentation:ack.none')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AcknowledgementsPanel;
