import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import {
  ChevronDownIcon,
  ArrowDownTrayIcon,
  CheckCircleIcon,
  MinusCircleIcon,
  XCircleIcon,
} from '@heroicons/react/24/solid';
import PoweredBy from './PoweredBy';
import { frameworkIcon } from '@/lib/compliance-portal/framework-icons';
import type { PortalAssurance, PortalView } from '@/lib/compliance-portal/dto';
import { PublicCard } from '@/components/documentation/PublicShell';

type Mark = 'OK' | 'NOT_OK' | 'NA';

const MarkIcon = ({ mark }: { mark: Mark }) => {
  const { t } = useTranslation('compliance-portal');
  // Distinct icon shape plus an accessible label: never colour alone.
  if (mark === 'OK') {
    return (
      <span className="inline-flex items-center">
        <CheckCircleIcon className="h-4 w-4 text-emerald-600" aria-hidden />
        <span className="sr-only">{t('marks.OK')}</span>
      </span>
    );
  }
  if (mark === 'NOT_OK') {
    return (
      <span className="inline-flex items-center">
        <XCircleIcon className="h-4 w-4 text-red-600" aria-hidden />
        <span className="sr-only">{t('marks.NOT_OK')}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center">
      <MinusCircleIcon className="h-4 w-4 text-slate-400" aria-hidden />
      <span className="sr-only">{t('marks.NA')}</span>
    </span>
  );
};

const SectionHeader = ({
  id,
  title,
  hint,
  count,
}: {
  id: string;
  title: string;
  hint?: string;
  count?: number;
}) => (
  <header className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-700 border-l-4 border-l-blue-600 bg-slate-50 dark:bg-slate-900">
    <h2
      id={id}
      className="scroll-mt-20 text-[15px] font-semibold text-slate-900 dark:text-slate-100"
    >
      {title}
      {count !== undefined && (
        <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 align-middle text-[12px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
          {count}
        </span>
      )}
    </h2>
    {hint && (
      <p className="text-[12px] text-slate-500 dark:text-slate-400">{hint}</p>
    )}
  </header>
);

const Pill = ({
  children,
  tone = 'slate',
}: {
  children: React.ReactNode;
  tone?: 'slate' | 'sky' | 'amber' | 'emerald';
}) => {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    sky: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
    amber:
      'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    emerald:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  };
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[12px] font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
};

type ControlRow = PortalView['controlStatus'] extends (infer F)[] | undefined
  ? F extends { controls: (infer C)[] }
    ? C
    : never
  : never;

/** Groups controls by their section heading, keeping catalogue order. */
const groupBySection = (controls: ControlRow[]) => {
  const groups: { label: string | null; controls: ControlRow[] }[] = [];
  for (const control of controls) {
    const label = control.section ?? null;
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.controls.push(control);
    else groups.push({ label, controls: [control] });
  }
  return groups;
};

const AssuranceBadge = ({ assurance }: { assurance: PortalAssurance }) => {
  const { t } = useTranslation('compliance-portal');
  const tone = assurance.expired
    ? 'amber'
    : assurance.status === 'CERTIFIED'
      ? 'emerald'
      : assurance.status === 'AUDITED'
        ? 'sky'
        : assurance.status === 'IN_PROGRESS'
          ? 'amber'
          : 'slate';
  return (
    <Pill tone={tone}>
      {t(`assurance.${assurance.expired ? 'EXPIRED' : assurance.status}`)}
    </Pill>
  );
};

const titleCase = (value: string) =>
  value.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

type StatusFilter = 'ALL' | 'OK' | 'NOT_OK' | 'NA';

/** Filter and search for one framework's control list (client-side only). */
const FrameworkControls = ({ controls }: { controls: ControlRow[] }) => {
  const { t } = useTranslation('compliance-portal');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const showTitles = controls.some((c) => c.title);
  const visible = controls.filter(
    (c) =>
      (status === 'ALL' || c.mark === status) &&
      (!needle ||
        c.ref.toLowerCase().includes(needle) ||
        (c.title ?? '').toLowerCase().includes(needle))
  );
  const filters: { id: StatusFilter; label: string }[] = [
    { id: 'ALL', label: t('controls.filter-all', { defaultValue: 'All' }) },
    { id: 'OK', label: t('marks.OK') },
    { id: 'NOT_OK', label: t('marks.NOT_OK') },
    { id: 'NA', label: t('marks.NA') },
  ];

  return (
    <div className="mt-3 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('controls.search', {
            defaultValue: 'Search controls',
          })}
          placeholder={t('controls.search', {
            defaultValue: 'Search controls',
          })}
          className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 text-[14px] text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 sm:max-w-xs"
        />
        <div role="group" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={status === f.id}
              onClick={() => setStatus(f.id)}
              className={`min-h-[40px] rounded-full border px-3 text-[13px] ${
                status === f.id
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <p
        role="status"
        className="text-[12px] text-slate-500 dark:text-slate-400"
      >
        {t('controls.showing', {
          shown: visible.length,
          total: controls.length,
          defaultValue: 'Showing {{shown}} of {{total}}',
        })}
      </p>
      {visible.length === 0 && (
        <p className="text-[14px] text-slate-600 dark:text-slate-300">
          {t('controls.no-match', { defaultValue: 'No controls match.' })}
        </p>
      )}
      {groupBySection(visible).map((group, gi) => {
        const ok = group.controls.filter((c) => c.mark === 'OK').length;
        return (
          <section key={group.label ?? gi}>
            {group.label && (
              <h4 className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-1 text-[14px] font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                <span>{group.label}</span>
                <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
                  {ok}/{group.controls.length}
                </span>
              </h4>
            )}
            <table className="w-full table-fixed text-left text-[14px] text-slate-700 dark:text-slate-300">
              <colgroup>
                <col className="w-20 sm:w-28" />
                {showTitles && <col />}
                <col className="w-9 sm:w-24" />
              </colgroup>
              <thead className="sr-only sm:not-sr-only">
                <tr className="text-[12px] text-slate-500 dark:text-slate-400">
                  <th
                    scope="col"
                    className="w-20 py-1 pr-2 font-medium sm:w-28"
                  >
                    {t('controls.code', { defaultValue: 'Code' })}
                  </th>
                  {showTitles && (
                    <th scope="col" className="py-1 pr-2 font-medium">
                      {t('controls.control', { defaultValue: 'Control' })}
                    </th>
                  )}
                  <th
                    scope="col"
                    className="w-9 py-1 text-center font-medium sm:w-24"
                  >
                    {t('controls.status', { defaultValue: 'Status' })}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {group.controls.map((c) => (
                  <tr key={c.ref}>
                    <td className="break-words py-1.5 pr-2 align-top font-mono text-[11px] text-slate-500 sm:text-[12px] dark:text-slate-400">
                      {c.ref}
                    </td>
                    {showTitles && (
                      <td className="break-words py-1.5 pr-2 align-top">
                        {c.title ?? ''}
                      </td>
                    )}
                    <td className="py-1.5 align-top">
                      <span className="flex justify-center">
                        <MarkIcon mark={c.mark} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
};

const PolicyList = ({
  policies,
  slug,
  lang,
  preview,
  live,
  date,
}: {
  policies: NonNullable<PortalView['policies']>;
  slug: string;
  lang: string;
  preview?: boolean;
  live?: boolean;
  date: (iso: string) => string;
}) => {
  const { t } = useTranslation('compliance-portal');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? policies.filter((p) => p.title.toLowerCase().includes(needle))
    : policies;

  if (policies.length === 0) {
    return (
      <p className="px-4 sm:px-6 py-4 text-[13px] text-slate-500">
        {t('policies.empty')}
      </p>
    );
  }
  return (
    <div>
      {policies.length > 5 && (
        <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:px-6">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('policies.search', {
              defaultValue: 'Search policies',
            })}
            placeholder={t('policies.search', {
              defaultValue: 'Search policies',
            })}
            className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 text-[14px] text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 sm:max-w-xs"
          />
        </div>
      )}
      {visible.length === 0 ? (
        <p className="px-4 sm:px-6 py-4 text-[14px] text-slate-600 dark:text-slate-300">
          {t('policies.no-match', { defaultValue: 'No policies match.' })}
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {visible.map((p) => (
            <li key={p.id} className="px-4 sm:px-6 py-3">
              {preview && !live ? (
                <span className="text-[14px] font-medium text-slate-900 dark:text-slate-100 break-words">
                  {p.title}
                </span>
              ) : (
                <Link
                  href={`/compliance/${slug}/policies/${p.id}?lang=${lang}`}
                  {...(preview
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                  className="inline-block py-1 text-[14px] font-medium text-sky-700 dark:text-sky-300 hover:underline break-words"
                >
                  {p.title}
                </Link>
              )}
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {[
                  `${p.version} · ${date(p.publishedAt)}`,
                  p.lastReviewed &&
                    t('policies.last-reviewed', {
                      date: date(p.lastReviewed),
                    }),
                  p.nextReview &&
                    t('policies.next-review', { date: date(p.nextReview) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const FILE_TYPE = 'PDF';

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Download link for a framework's certificate; plain text while the portal is unpublished. */
const CertificateLink = ({
  href,
  certificate,
}: {
  href?: string;
  certificate: { filename: string; size: number };
}) => {
  const { t } = useTranslation('compliance-portal');
  const label = t('assurance.download-certificate', {
    defaultValue: 'Download certificate',
  });
  const content = (
    <>
      <ArrowDownTrayIcon className="h-4 w-4" aria-hidden />
      {label}
      <span className="font-normal text-slate-500 dark:text-slate-400">
        {`(${FILE_TYPE}, ${formatSize(certificate.size)})`}
      </span>
    </>
  );
  const classes =
    'mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-medium';
  return href ? (
    <a
      href={href}
      download={certificate.filename}
      className={`${classes} text-sky-700 hover:underline dark:text-sky-300`}
    >
      {content}
    </a>
  ) : (
    <span className={`${classes} text-slate-600 dark:text-slate-300`}>
      {content}
    </span>
  );
};

const PortalPage = ({
  view,
  slug,
  lang,
  preview,
  live,
}: {
  view: PortalView;
  slug: string;
  lang: string;
  preview?: boolean;
  /** Preview only: the portal is published, so policy links resolve publicly. */
  live?: boolean;
}) => {
  const { t } = useTranslation(['compliance-portal', 'rpa']);
  const sections = [
    view.privacy && 'privacy',
    view.subprocessors && 'subprocessors',
    view.controlStatus && 'controls',
    view.policies && 'policies',
  ].filter(Boolean) as string[];

  const controlTotal = (view.controlStatus ?? []).reduce(
    (sum, f) => sum + f.controls.length,
    0
  );
  const hasFrameworks = !!view.controlStatus && view.controlStatus.length > 0;
  const stats = [
    hasFrameworks && {
      key: 'controls',
      label: t('compliance-portal:stats.controls', {
        defaultValue: 'Controls',
      }),
      value: controlTotal,
      dot: 'bg-emerald-500',
    },
    view.policies && {
      key: 'policies',
      label: t('compliance-portal:nav.policies'),
      value: view.policies.length,
      dot: 'bg-violet-500',
    },
    view.subprocessors && {
      key: 'subprocessors',
      label: t('compliance-portal:nav.subprocessors'),
      value: view.subprocessors.length,
      dot: 'bg-amber-500',
    },
  ].filter(Boolean) as {
    key: string;
    label: string;
    value: string | number;
    dot: string;
  }[];

  const date = (iso: string) =>
    new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(
      new Date(iso)
    );

  return (
    <div className="space-y-5">
      {preview && (
        <p
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100"
        >
          {t('compliance-portal:preview-banner')}
        </p>
      )}

      <header className="rounded-xl border border-blue-200 dark:border-blue-800/50 bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950/40 dark:to-blue-900/30 px-5 py-5 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
          {t('compliance-portal:title')}
        </p>
        <h1 className="mt-1 text-[28px] font-bold leading-tight text-blue-900 dark:text-blue-100 break-words">
          {view.team.name}
        </h1>
        <p className="mt-1 text-[12px] text-slate-600 dark:text-slate-400">
          {t('compliance-portal:last-updated', {
            date: date(view.generatedAt),
          })}
        </p>
        {view.intro && (
          <p className="mt-3 text-[14px] text-slate-700 dark:text-slate-300 whitespace-pre-line">
            {view.intro}
          </p>
        )}
        {view.contactEmail && (
          <p className="mt-2 text-[13px] text-slate-700 dark:text-slate-300">
            {t('compliance-portal:contact')}{' '}
            <a
              className="inline-block py-1 font-medium text-blue-700 dark:text-blue-300 underline"
              href={`mailto:${view.contactEmail}`}
            >
              {view.contactEmail}
            </a>
          </p>
        )}
      </header>

      {sections.length > 1 && (
        <nav
          aria-label={t('compliance-portal:sections')}
          className="sticky top-0 z-10 -mx-1 flex flex-wrap gap-2 bg-slate-50/90 px-1 py-2 backdrop-blur dark:bg-slate-900/90"
        >
          {sections.map((s) => (
            <a
              key={s}
              href={`#${s}`}
              className="rounded-full border border-slate-300 dark:border-slate-600 inline-flex min-h-[40px] items-center px-4 text-[13px] text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-slate-800"
            >
              {t(`compliance-portal:nav.${s}`)}
            </a>
          ))}
        </nav>
      )}

      {hasFrameworks && (
        <section
          aria-label={t('compliance-portal:stats.frameworks', {
            defaultValue: 'Frameworks reported',
          })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-5 dark:border-slate-700 dark:bg-slate-800"
        >
          <h2 className="text-center text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400">
            {t('compliance-portal:stats.frameworks', {
              defaultValue: 'Frameworks reported',
            })}
          </h2>
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-4">
            {view.controlStatus?.map((f) => {
              const icon = frameworkIcon(f.frameworkKey);
              return (
                <li key={f.frameworkKey} className="sm:w-32">
                  <a
                    href={`#fw-${f.frameworkKey}`}
                    className="flex h-full w-full flex-col items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-2 py-3 text-center sm:w-32 sm:px-3 sm:py-4 transition-colors hover:bg-blue-100 dark:border-blue-800/50 dark:bg-blue-950/30 dark:hover:bg-blue-900/40"
                  >
                    {icon && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={icon}
                        alt=""
                        width={48}
                        height={48}
                        className="h-10 w-10 sm:h-12 sm:w-12"
                      />
                    )}
                    <span className="text-[12px] font-semibold leading-tight text-blue-800 dark:text-blue-200 break-words">
                      {f.frameworkName}
                    </span>
                    {f.assurance && <AssuranceBadge assurance={f.assurance} />}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {stats.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {stats.map((st) => (
            <div
              key={st.key}
              className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800"
            >
              <dt className="flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                <span
                  aria-hidden
                  className={`h-2 w-2 rounded-full ${st.dot}`}
                />
                {st.label}
              </dt>
              <dd className="mt-1 text-xl font-semibold leading-none tabular-nums text-slate-900 dark:text-slate-100">
                {st.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {sections.length === 0 && (
        <p className="text-[14px] text-slate-600 dark:text-slate-300">
          {t('compliance-portal:nothing-published')}
        </p>
      )}

      {view.privacy && (
        <PublicCard label={t('compliance-portal:nav.privacy')}>
          <SectionHeader
            id="privacy"
            title={t('compliance-portal:privacy.title')}
            hint={t('compliance-portal:privacy.hint')}
          />
          {view.privacy.dataCategories.length === 0 &&
          view.privacy.dataSubjects.length === 0 &&
          view.privacy.retention.length === 0 ? (
            <p className="px-4 sm:px-6 py-4 text-[13px] text-slate-500">
              {t('compliance-portal:privacy.empty')}
            </p>
          ) : (
            <dl className="divide-y divide-slate-200 dark:divide-slate-700">
              {(
                [
                  ['categories', view.privacy.dataCategories, 'category'],
                  ['subjects', view.privacy.dataSubjects, 'data-subject'],
                  ['retention', view.privacy.retention, null],
                ] as const
              ).map(
                ([key, values, ns]) =>
                  values.length > 0 && (
                    <div key={key} className="px-4 sm:px-6 py-4">
                      <dt className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                        {t(`compliance-portal:privacy.${key}`)}
                      </dt>
                      <dd className="mt-2 flex flex-wrap gap-1.5">
                        {values.map((v) => (
                          <Pill key={v}>
                            {ns ? t(`rpa:${ns}.${v}`, { defaultValue: v }) : v}
                          </Pill>
                        ))}
                      </dd>
                    </div>
                  )
              )}
              <div className="px-4 sm:px-6 py-4">
                <dt className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                  {t('compliance-portal:privacy.special')}
                </dt>
                <dd className="mt-2 flex flex-wrap gap-1.5">
                  {view.privacy.specialCategories.length === 0 ? (
                    <span className="text-[13px] text-slate-600 dark:text-slate-300">
                      {t('compliance-portal:privacy.no-special')}
                    </span>
                  ) : (
                    view.privacy.specialCategories.map((v) => (
                      <Pill key={v} tone="amber">
                        {t(`rpa:special-category.${v}`, { defaultValue: v })}
                      </Pill>
                    ))
                  )}
                </dd>
              </div>
            </dl>
          )}
        </PublicCard>
      )}

      {view.subprocessors && (
        <PublicCard label={t('compliance-portal:nav.subprocessors')}>
          <SectionHeader
            id="subprocessors"
            title={t('compliance-portal:subprocessors.title')}
            hint={t('compliance-portal:subprocessors.hint')}
            count={view.subprocessors.length}
          />
          {view.subprocessors.length === 0 ? (
            <p className="px-4 sm:px-6 py-4 text-[13px] text-slate-500">
              {t('compliance-portal:subprocessors.empty')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
              {view.subprocessors.map((s) => (
                <li key={s.name} className="px-4 sm:px-6 py-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[14px] font-semibold text-slate-900 dark:text-slate-100 break-words">
                      {s.name}
                    </h3>
                    {s.country && <Pill>{titleCase(s.country)}</Pill>}
                    {s.transfer && (
                      <>
                        {s.transfer.outsideEeaOrAdequate && (
                          <Pill tone="amber">
                            {t('compliance-portal:subprocessors.third-country')}
                          </Pill>
                        )}
                        {s.transfer.safeguard && (
                          <Pill tone="sky">
                            {t(
                              `compliance-portal:safeguards.${s.transfer.safeguard}`
                            )}
                          </Pill>
                        )}
                        {s.transfer.tiaCompleted && (
                          <Pill tone="emerald">
                            {t('compliance-portal:subprocessors.tia-completed')}
                          </Pill>
                        )}
                      </>
                    )}
                  </div>
                  <ul className="space-y-2">
                    {s.records.map((r, i) => (
                      <li
                        key={i}
                        className="text-[13px] text-slate-700 dark:text-slate-300"
                      >
                        {r.purpose && (
                          <p>
                            <span className="text-slate-500 dark:text-slate-400">
                              {t('compliance-portal:subprocessors.purpose')}:{' '}
                            </span>
                            {r.purpose}
                          </p>
                        )}
                        {r.securityMeasureTypes.length > 0 && (
                          <p className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="text-slate-500 dark:text-slate-400">
                              {t('compliance-portal:subprocessors.measures')}:
                            </span>
                            {r.securityMeasureTypes.map((m) => (
                              <Pill key={m}>
                                {t(`rpa:toms.${m}`, { defaultValue: m })}
                              </Pill>
                            ))}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </PublicCard>
      )}

      {view.controlStatus && (
        <PublicCard label={t('compliance-portal:nav.controls')}>
          <SectionHeader
            id="controls"
            title={t('compliance-portal:controls.title')}
            hint={t('compliance-portal:controls.hint')}
          />
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:px-6">
            <ul
              aria-label={t('compliance-portal:controls.legend-title', {
                defaultValue: 'Status legend',
              })}
              className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-slate-700 dark:text-slate-300"
            >
              {(['OK', 'NOT_OK', 'NA'] as const).map((m) => (
                <li key={m} className="inline-flex items-center gap-1.5">
                  <MarkIcon mark={m} />
                  <span aria-hidden>{t(`compliance-portal:marks.${m}`)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
              {t('compliance-portal:controls.legend')}
            </p>
            {view.controlStatus.some(
              (f) => f.assurance?.status === 'SELF_ASSESSED'
            ) && (
              <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
                {t('compliance-portal:assurance.note')}
              </p>
            )}
          </div>
          {view.controlStatus.length === 0 ? (
            <p className="px-4 sm:px-6 py-4 text-[13px] text-slate-500">
              {t('compliance-portal:controls.empty')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
              {view.controlStatus.map((f) => (
                <li
                  key={f.frameworkKey}
                  id={`fw-${f.frameworkKey}`}
                  className="px-4 sm:px-6 py-4 scroll-mt-20"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                      {f.frameworkName}
                    </h3>
                    {f.assurance && <AssuranceBadge assurance={f.assurance} />}
                  </div>
                  {f.assurance &&
                    (f.assurance.body ||
                      f.assurance.scope ||
                      f.assurance.validUntil) && (
                      <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">
                        {[
                          f.assurance.body &&
                            t('compliance-portal:assurance.issued-by', {
                              body: f.assurance.body,
                            }),
                          f.assurance.scope &&
                            t('compliance-portal:assurance.scope', {
                              scope: f.assurance.scope,
                            }),
                          f.assurance.validUntil &&
                            t(
                              f.assurance.expired
                                ? 'compliance-portal:assurance.expired-on'
                                : 'compliance-portal:assurance.valid-until',
                              { date: date(f.assurance.validUntil) }
                            ),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  {f.assurance?.certificate && (
                    <CertificateLink
                      href={
                        preview && !live
                          ? undefined
                          : `/api/compliance/${slug}/certificates/${f.frameworkKey}`
                      }
                      certificate={f.assurance.certificate}
                    />
                  )}
                  <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-700 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <MarkIcon mark="OK" /> {f.totals.ok}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MarkIcon mark="NOT_OK" /> {f.totals.notOk}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MarkIcon mark="NA" /> {f.totals.notApplicable}
                    </span>
                  </p>
                  <div
                    className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                    aria-hidden
                  >
                    <span
                      className="bg-emerald-500"
                      style={{
                        width: `${(f.totals.ok / Math.max(f.controls.length, 1)) * 100}%`,
                      }}
                    />
                  </div>
                  <details className="group mt-3">
                    <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-lg border border-slate-200 px-3 text-[13px] font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-700/50 [&::-webkit-details-marker]:hidden">
                      <span>
                        {t('compliance-portal:controls.show-list', {
                          count: f.controls.length,
                        })}
                      </span>
                      <ChevronDownIcon
                        aria-hidden
                        className="h-4 w-4 transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <FrameworkControls controls={f.controls} />
                  </details>
                </li>
              ))}
            </ul>
          )}
        </PublicCard>
      )}

      {view.policies && (
        <PublicCard label={t('compliance-portal:nav.policies')}>
          <SectionHeader
            id="policies"
            title={t('compliance-portal:policies.title')}
            count={view.policies.length}
          />
          <PolicyList
            policies={view.policies}
            slug={slug}
            lang={lang}
            preview={preview}
            live={live}
            date={date}
          />
        </PublicCard>
      )}

      <PoweredBy className="mt-2" />
    </div>
  );
};

export default PortalPage;
