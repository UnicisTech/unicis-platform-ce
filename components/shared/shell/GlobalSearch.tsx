import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import Image from 'next/image';
import { Search } from 'lucide-react';
import { ChartBarIcon, QueueListIcon } from '@heroicons/react/24/solid';
import { Cog6ToothIcon } from '@heroicons/react/24/outline';
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from '@/components/shadcn/ui/command';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import PolicyHubIcon from '@/components/documentation/PolicyHubIcon';
import useTeamTasks from 'hooks/useTeamTasks';
import useCanAccess from 'hooks/useCanAccess';
import { useAssetModuleAccess } from 'hooks/fleets/useAssetModuleAccess';
import { cn } from '@/components/shadcn/lib/utils';
import { DialogTitle, DialogDescription } from '@/components/shadcn/ui/dialog';
import { trackSiteSearch } from '@/lib/matomo/client';
import type { Task } from 'types';
import {
  getAllCscControls,
  getIncidentReport,
  getPiaRisk,
  getRmRisk,
  getRpaProcedure,
  getTaskModules,
  getTiaProcedure,
  type TaskModuleKey,
} from '@/lib/properties';
import { useDocumentationCounts } from 'hooks/useDocumentation';
import {
  documentationModuleKey,
  hasLinkedDocument,
} from '@/lib/tasks/moduleFilter';

// ── Module logo helper ─────────────────────────────────────────────────────────
function LogoIcon({ src }: { src: string }) {
  return (
    <Image
      src={src}
      alt=""
      width={16}
      height={16}
      style={{ width: '16px', height: '16px', objectFit: 'contain' }}
    />
  );
}

// ── Module nav items — icons mirror TeamNavigation.tsx exactly ────────────────
const MODULE_ITEMS: {
  labelKey: string;
  path: string;
  Icon: () => JSX.Element;
}[] = [
  {
    labelKey: 'team-dashboard',
    path: '/dashboard',
    Icon: () => (
      <ChartBarIcon className="w-4 h-4 fill-blue-600 flex-shrink-0" />
    ),
  },
  {
    labelKey: 'all-tasks',
    path: '/tasks',
    Icon: () => (
      <QueueListIcon className="w-4 h-4 fill-blue-600 flex-shrink-0" />
    ),
  },
  {
    labelKey: 'fleet:asset-management',
    path: '/asset',
    Icon: () => <LogoIcon src="/asset-dashboard.png" />,
  },
  {
    labelKey: 'rpa-activities',
    path: '/rpa',
    Icon: () => <LogoIcon src="/unicis-rpa-logo.png" />,
  },
  {
    labelKey: 'tia',
    path: '/tia',
    Icon: () => <LogoIcon src="/unicis-tia-logo.png" />,
  },
  {
    labelKey: 'pia',
    path: '/pia',
    Icon: () => <LogoIcon src="/unicis-privacy-impact-logo.png" />,
  },
  {
    labelKey: 'documentation:module-name',
    path: '/documentation',
    Icon: () => (
      <PolicyHubIcon className="inline-block h-4 w-4 flex-shrink-0" />
    ),
  },
  {
    labelKey: 'csc',
    path: '/csc',
    Icon: () => <LogoIcon src="/unicis-csc-logo.png" />,
  },
  {
    labelKey: 'iap',
    path: '/iap',
    Icon: () => <LogoIcon src="/unicis-iap-logo.png" />,
  },
  {
    labelKey: 'rm',
    path: '/risk-management',
    Icon: () => <LogoIcon src="/unicis-risk-logo.png" />,
  },
  {
    labelKey: 'settings',
    path: '/settings',
    Icon: () => (
      <Cog6ToothIcon className="w-4 h-4 stroke-blue-600 flex-shrink-0" />
    ),
  },
  {
    labelKey: 'incident-management',
    path: '/incident-management',
    Icon: () => <LogoIcon src="/unicis-incident-logo.svg" />,
  },
];

type CanAccess = ReturnType<typeof useCanAccess>['canAccess'];

export const getVisibleSearchModules = ({
  slug,
  canAccess,
  hasAssetModuleAccess,
}: {
  slug: string;
  canAccess: CanAccess;
  hasAssetModuleAccess: boolean;
}) =>
  MODULE_ITEMS.filter((module) => {
    if (!slug) return false;
    if (module.path === '/asset') return hasAssetModuleAccess;
    if (module.path === '/rpa') return canAccess('rpa', ['read']);
    if (module.path === '/tia') return canAccess('tia', ['read']);
    if (module.path === '/pia') return canAccess('pia', ['read']);
    if (module.path === '/csc') return canAccess('csc', ['read']);
    if (module.path === '/documentation')
      return canAccess('documentation', ['read']);
    if (module.path === '/iap') return canAccess('iap_course', ['update']);
    if (module.path === '/risk-management') return canAccess('rm', ['read']);
    if (module.path === '/incident-management')
      return canAccess('incident', ['read']);
    return true;
  });

// ── Module badge colours ───────────────────────────────────────────────────────
const MODULE_BADGE: Record<string, string> = {
  rpa: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700',
  tia: 'bg-purple-50 text-purple-700',
  pia: 'bg-rose-50 text-rose-700',
  csc: 'bg-emerald-50 text-emerald-700',
  rm: 'bg-amber-50 text-amber-700',
  incident:
    'bg-orange-100 dark:bg-orange-950/40 text-orange-800 dark:text-orange-400',
  plm: 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300',
};

// ── Status colour dot ──────────────────────────────────────────────────────────
const STATUS_DOTS: Record<string, string> = {
  todo: 'bg-slate-400',
  inprogress: 'bg-ub-blue',
  inreview: 'bg-ub-purple',
  feedback: 'bg-ub-amber',
  done: 'bg-ub-green',
  failed: 'bg-ub-red',
};

// ── Collect which modules a task belongs to ────────────────────────────────────
const TASK_MODULE_LABELS: Record<TaskModuleKey, string> = {
  rpa_procedure: 'rpa',
  tia_procedure: 'tia',
  pia_risk: 'pia',
  csc_controls: 'csc',
  rm_risk: 'rm',
  incident_report: 'incident',
};

export function getTaskModuleKeys(
  properties: unknown,
  hasDocument = false
): string[] {
  const keys = getTaskModules(properties).map((key) => TASK_MODULE_LABELS[key]);
  return hasDocument ? [...keys, documentationModuleKey] : keys;
}

// ── Build a flat string of ALL searchable text for a task ─────────────────────
// This feeds into cmdk's value prop so fuzzy-search spans every field.
export function buildSearchIndex(task: Task): string {
  const parts: string[] = [
    String(task.taskNumber),
    task.title,
    (task as Task & { description?: string }).description ?? '',
    task.status,
    task.priority,
  ];

  // ── RPA ────────────────────────────────────────────────────────────────────
  const rpa = getRpaProcedure(task.properties);
  if (rpa) {
    const info = rpa[0];
    const details = rpa[1];
    const recip = rpa[2];
    const xfer = rpa[3];
    if (info) {
      parts.push(str(info.controller), str(info.dpo), str(info.reviewDate));
    }
    if (details) {
      parts.push(
        str(details.purpose),
        str(details.retentionperiod),
        str(details.commentsretention),
        ...details.category,
        ...details.datasubject,
        ...details.specialcategory
      );
    }
    if (recip) {
      parts.push(str(recip.recipientType), str(recip.recipientdetails));
    }
    if (xfer) {
      parts.push(str(xfer.recipient), str(xfer.country), ...xfer.guarantee);
    }
  }

  // ── TIA ────────────────────────────────────────────────────────────────────
  const tia = getTiaProcedure(task.properties);
  if (tia) {
    const info = tia[0];
    if (info) {
      parts.push(
        str(info.DataExporter),
        str(info.CountryDataExporter),
        str(info.DataImporter),
        str(info.CountryDataImporter),
        str(info.TransferScenario),
        str(info.DataAtIssue),
        str(info.HowDataTransfer),
        str(info.LawImporterCountry)
      );
    }
    const step2 = tia[1];
    if (step2) {
      parts.push(
        str(step2.ReasonEncryptionInTransit),
        str(step2.ReasonTransferMechanism),
        str(step2.ReasonLawfulAccess)
      );
    }
  }

  // ── PIA ────────────────────────────────────────────────────────────────────
  const pia = getPiaRisk(task.properties);
  if (pia) {
    const nec = pia[0];
    const conf = pia[1];
    const avail = pia[2];
    const trans = pia[3];
    const guar = pia[4];
    if (nec)
      parts.push(
        str(nec.isDataProcessingNecessaryAssessment),
        str(nec.isProportionalToPurposeAssessment)
      );
    if (conf) parts.push(str(conf.confidentialityAssessment));
    if (avail) parts.push(str(avail.availabilityAssessment));
    if (trans) parts.push(str(trans.transparencyAssessment));
    if (guar)
      parts.push(
        str(guar.guarantees),
        str(guar.securityMeasures),
        str(guar.dealingWithResidualRiskAssessment)
      );
  }

  // ── Risk Management ─────────────────────────────────────────────────────────
  const rm = getRmRisk(task.properties);
  if (rm) {
    const risk = rm[0];
    const treat = rm[1];
    if (risk)
      parts.push(str(risk.Risk), str(risk.AssetOwner), str(risk.Impact));
    if (treat) parts.push(str(treat.RiskTreatment), str(treat.TreatmentCost));
  }

  const incident = getIncidentReport(task.properties);
  if (incident) {
    parts.push(
      `INC-${task.taskNumber}`,
      incident.Description,
      incident.Scope,
      incident.AssetName ?? ''
    );
  }

  // ── CSC control IDs ─────────────────────────────────────────────────────────
  parts.push(...getAllCscControls(task.properties));

  return parts.filter(Boolean).join(' ');
}

// tiny helpers
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
// ── Keyboard shortcut hint ─────────────────────────────────────────────────────
function ShortcutHint() {
  const isMac =
    typeof navigator !== 'undefined' &&
    navigator.platform.toUpperCase().includes('MAC');
  return (
    <kbd className="hidden sm:flex items-center gap-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-400 font-mono leading-none">
      {isMac ? '⌘' : 'Ctrl'}
      <span>K</span>
    </kbd>
  );
}

// ── Task row inside the dialog ─────────────────────────────────────────────────
function TaskRow({ task, hasDocument }: { task: Task; hasDocument: boolean }) {
  const moduleKeys = getTaskModuleKeys(task.properties, hasDocument);
  const incident = getIncidentReport(task.properties);
  const description = incident
    ? [incident.Description, incident.Scope, incident.AssetName]
        .filter(Boolean)
        .join(' · ')
    : (task as Task & { description?: string }).description;

  return (
    <div className="flex items-start gap-2 min-w-0 flex-1">
      {/* Module icon: use module logo if has exactly 1 module, else QueueList */}
      <div className="flex-shrink-0 mt-0.5">
        {moduleKeys.length === 1 && moduleKeys[0] === 'rpa' && (
          <LogoIcon src="/unicis-rpa-logo.png" />
        )}
        {moduleKeys.length === 1 && moduleKeys[0] === 'tia' && (
          <LogoIcon src="/unicis-tia-logo.png" />
        )}
        {moduleKeys.length === 1 && moduleKeys[0] === 'pia' && (
          <LogoIcon src="/unicis-privacy-impact-logo.png" />
        )}
        {moduleKeys.length === 1 && moduleKeys[0] === 'csc' && (
          <LogoIcon src="/unicis-csc-logo.png" />
        )}
        {moduleKeys.length === 1 && moduleKeys[0] === 'rm' && (
          <LogoIcon src="/unicis-risk-logo.png" />
        )}
        {moduleKeys.length === 1 && moduleKeys[0] === 'incident' && (
          <LogoIcon src="/unicis-incident-logo.svg" />
        )}
        {moduleKeys.length === 1 &&
          moduleKeys[0] === documentationModuleKey && (
            <PolicyHubIcon className="inline-block h-4 w-4 flex-shrink-0" />
          )}
        {(moduleKeys.length === 0 || moduleKeys.length > 1) && (
          <QueueListIcon className="w-4 h-4 fill-blue-600" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        {/* Title row */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Status dot */}
          <span
            className={cn(
              'w-2 h-2 rounded-full flex-shrink-0',
              STATUS_DOTS[task.status] ?? 'bg-slate-300 dark:bg-slate-600'
            )}
          />
          <span className="text-[13px] font-medium truncate">{task.title}</span>
          <span className="text-[11px] text-slate-600 dark:text-slate-300 flex-shrink-0">
            #{task.taskNumber}
          </span>
        </div>

        {/* Module badges + description snippet */}
        <div className="flex items-center gap-1 mt-0.5 flex-wrap">
          {moduleKeys.map((key) => (
            <span
              key={key}
              className={cn(
                'inline-flex items-center px-1.5 py-0 rounded text-[11px] font-medium leading-4',
                MODULE_BADGE[key] ??
                  'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              {key === 'incident' ? 'INC' : key.toUpperCase()}
            </span>
          ))}
          {description && (
            <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[300px]">
              {description
                .replace(/<[^>]+>/g, ' ')
                .trim()
                .slice(0, 120)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
export default function GlobalSearch() {
  const router = useRouter();
  const { t } = useTranslation(['common', 'fleet', 'documentation']);
  const [open, setOpen] = useState(false);
  const slug = (router.query.slug as string) || '';
  const { tasks } = useTeamTasks(slug);
  const { canAccess } = useCanAccess(slug);
  const { isReady: hasAssetModuleAccess } = useAssetModuleAccess(slug);
  const [query, setQuery] = useState('');
  // Documents (title, slug, content) respect draft visibility by role on the server
  const docQuery = query.trim();
  const { data: docResults } = useSWR<{
    data: { id: string; title: string; type: string; version: number }[];
  }>(
    open && slug && canAccess('documentation', ['read']) && docQuery.length >= 2
      ? `/api/teams/${slug}/documentation/search?q=${encodeURIComponent(docQuery)}`
      : null,
    fetcher
  );
  const { byTask: documentCounts } = useDocumentationCounts(
    slug || undefined,
    open && canAccess('documentation', ['read'])
  );
  const searchTrackTimer = useRef<ReturnType<typeof setTimeout>>();

  // Debounced Matomo site-search tracking — the palette filters in-memory,
  // so there's no URL/query-param for Matomo's automatic detection to see.
  useEffect(() => {
    if (searchTrackTimer.current) clearTimeout(searchTrackTimer.current);
    if (!query.trim()) return;

    searchTrackTimer.current = setTimeout(() => {
      const resultsCount = (tasks ?? []).filter((task) =>
        buildSearchIndex(task).toLowerCase().includes(query.toLowerCase())
      ).length;
      trackSiteSearch(query.trim(), 'global-search', resultsCount);
    }, 600);

    return () => {
      if (searchTrackTimer.current) clearTimeout(searchTrackTimer.current);
    };
  }, [query, tasks]);

  // ⌘K / Ctrl+K listener
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  const navigate = useCallback(
    (path: string) => {
      setOpen(false);
      router.push(path);
    },
    [router]
  );

  // Filter module items by access — mirrors TeamNavigation.tsx visibility rules
  const visibleModules = getVisibleSearchModules({
    slug,
    canAccess,
    hasAssetModuleAccess,
  });

  return (
    <>
      {/* Trigger button */}
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-white dark:hover:bg-slate-800 hover:border-ub-blue-border px-2.5 py-1.5 text-[12px] text-slate-500 dark:text-slate-400 transition-colors"
        aria-label={t('search.placeholder')}
      >
        <Search size={13} aria-hidden />
        <span className="hidden sm:inline text-[12px]">
          {t('search.placeholder')}
        </span>
        <ShortcutHint />
      </button>

      {/* Command dialog */}
      <CommandDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <DialogTitle className="sr-only">{t('search.placeholder')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t('search.quick-nav')} · {t('search.tasks')}
        </DialogDescription>
        <CommandInput
          placeholder={t('search.placeholder')}
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>{t('search.no-results')}</CommandEmpty>

          {/* Quick navigate */}
          <CommandGroup heading={t('search.quick-nav')}>
            {visibleModules.map((m) => (
              <CommandItem
                key={m.path}
                value={`nav ${m.path} ${t(m.labelKey)}`}
                onSelect={() => navigate(`/teams/${slug}${m.path}`)}
                className="flex items-center gap-2.5"
              >
                <m.Icon />
                <span className="text-[13px]">{t(m.labelKey)}</span>
                <CommandShortcut className="text-slate-600 dark:text-slate-300">
                  {t('search.open')}
                </CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>

          {/* Tasks — full-text search across all module fields */}
          {tasks && tasks.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={t('search.tasks')}>
                {tasks.map((task) => (
                  <CommandItem
                    key={task.id}
                    // value = the full search index; cmdk filters on this string
                    value={buildSearchIndex(task)}
                    onSelect={() =>
                      navigate(`/teams/${slug}/tasks/${task.taskNumber}`)
                    }
                    className="py-2"
                  >
                    <TaskRow
                      task={task}
                      hasDocument={hasLinkedDocument(task.id, documentCounts)}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}

          {docResults?.data && docResults.data.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={t('documentation:search-heading')}>
                {docResults.data.map((doc) => (
                  <CommandItem
                    key={doc.id}
                    // always matches: the server already filtered by the query
                    value={`documentation ${docQuery} ${doc.title}`}
                    onSelect={() =>
                      navigate(`/teams/${slug}/documentation/${doc.id}`)
                    }
                    className="flex items-center gap-2.5 py-2"
                  >
                    <PolicyHubIcon className="inline-block h-4 w-4 flex-shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-[13px]">
                      {doc.title}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t(`documentation:type.${doc.type}`)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
