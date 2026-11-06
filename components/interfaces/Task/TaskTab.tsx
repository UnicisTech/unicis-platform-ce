import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import useCanAccess from 'hooks/useCanAccess';
import { taskNavigations } from '@/lib/tasks';
import { cn } from '@/components/shadcn/lib/utils';
import { useRef, type KeyboardEvent } from 'react';

/** Derive a stable HTML-safe ID from a tab name, e.g. "Processing Activities" → "task-tab-processing-activities" */
export const toTaskTabId = (name: string) =>
  `task-tab-${name.toLowerCase().replace(/\s+/g, '-')}`;
/** Panel ID matching a tab name — used by parent to wire up role="tabpanel" */
export const toTaskPanelId = (name: string) =>
  `task-panel-${name.toLowerCase().replace(/\s+/g, '-')}`;

const TaskTab = ({
  activeTab,
  setActiveTab,
}: {
  activeTab: string;
  setActiveTab: (name: string) => void;
}) => {
  const { t } = useTranslation('common');
  const router = useRouter();
  const slug = typeof router.query.slug === 'string' ? router.query.slug : '';
  const { canAccess } = useCanAccess(slug);
  const navigations = taskNavigations(
    activeTab,
    canAccess('incident', ['read'])
  );
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const navigateByKey = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % navigations.length
        : event.key === 'ArrowLeft'
          ? (index + navigations.length - 1) % navigations.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? navigations.length - 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    setActiveTab(navigations[target].name);
    tabRefs.current[target]?.focus();
  };

  // Map navigation name → i18n key (falls back to raw name if no key exists)
  const labelKey: Record<string, string> = {
    Overview: 'overview',
    'Processing Activities': 'rpa-activities',
    'Transfer Impact Assessment': 'tia',
    'Privacy Impact Assessment': 'pia',
    'Cybersecurity Controls': 'csc',
    'Risk Management': 'rm',
    'Incident Management': 'incident-report',
  };

  return (
    <div
      className="inline-flex max-w-full gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-[3px] mb-4 flex-wrap"
      role="tablist"
      aria-label={t('module')}
    >
      {navigations.map((menu, index) => (
        <button
          type="button"
          ref={(node) => {
            tabRefs.current[index] = node;
          }}
          key={menu.name}
          id={toTaskTabId(menu.name)}
          role="tab"
          aria-selected={menu.active}
          tabIndex={menu.active ? 0 : -1}
          aria-controls={toTaskPanelId(menu.name)}
          onClick={() => setActiveTab(menu.name)}
          onKeyDown={(event) => navigateByKey(event, index)}
          className={cn(
            'max-w-full px-3 py-[6px] text-[12px] font-medium rounded-md transition-all whitespace-normal break-words [overflow-wrap:anywhere]',
            menu.active
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-700 dark:text-slate-200 bg-transparent border border-transparent'
          )}
        >
          {t(labelKey[menu.name] ?? menu.name, menu.name)}
        </button>
      ))}
    </div>
  );
};

export default TaskTab;
