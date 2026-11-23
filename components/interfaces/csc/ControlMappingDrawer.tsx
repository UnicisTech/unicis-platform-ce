import React, { useState } from 'react';
import { X, Link2, Check, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import type { ISO, Task } from 'types';
import { isoValueToLabel } from '@/lib/csc/csc-frameworks';
import { getFrameworkMappings } from '@/lib/csc/framework-mapping-utils';
import '@/lib/csc/framework-mappings';
import frameworks from '@/lib/csc/frameworks';
import { cn } from '@/components/shadcn/lib/utils';
import { Badge } from '@/components/shadcn/ui/badge';
import { Button } from '@/components/shadcn/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/shadcn/ui/drawer';
import { getCscControls } from '@/lib/properties';
import useControlGuidance from '@/hooks/useControlGuidance';
import useCanAccess from 'hooks/useCanAccess';
import { versionLabel } from '@/components/documentation/utils';
import { usePoliciesForControl } from '@/hooks/useDocumentation';

interface ControlMappingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  controlId: string;
  controlCode: string;
  controlTitle: string;
  currentFramework: ISO;
  enabledFrameworks: ISO[];
  tasks: Task[];
  onLinkTask: (
    taskNumber: number,
    controlId: string,
    iso: ISO
  ) => Promise<void>;
  /** Bulk-link tasks to mapped controls across frameworks, propagating source status */
  onBulkLinkMapped: (
    taskNumbers: number[],
    mappedControls: Array<{ controlId: string; framework: ISO }>,
    sourceControlId?: string
  ) => Promise<void>;
  /** Hide all task-linking controls (e.g. for the auditor role) */
  readOnly?: boolean;
  canWriteFramework: (framework: ISO) => boolean;
}

const RELATIONSHIP_BADGE: Record<string, 'default' | 'secondary' | 'outline'> =
  {
    equivalent: 'default',
    implements: 'secondary',
    subset: 'outline',
    superset: 'secondary',
    related: 'outline',
  };

const TASK_STATUS_BADGE: Record<string, 'default' | 'secondary' | 'outline'> = {
  done: 'default',
  inProgress: 'secondary',
  backlog: 'outline',
  todo: 'outline',
  failed: 'outline',
};

export default function ControlMappingDrawer({
  isOpen,
  onClose,
  controlId,
  controlCode,
  controlTitle,
  currentFramework,
  enabledFrameworks,
  tasks,
  onLinkTask,
  onBulkLinkMapped,
  readOnly = false,
  canWriteFramework,
}: ControlMappingDrawerProps) {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const { slug } = useRouter().query;
  const { canAccess } = useCanAccess(slug as string);
  const policies = usePoliciesForControl(
    canAccess('documentation', ['read']) ? (slug as string) : undefined,
    currentFramework,
    controlId
  );
  const { guidance } = useControlGuidance(
    currentFramework,
    controlId,
    i18n.language
  );
  const [bulkLoading, setBulkLoading] = useState(false);
  const [perControlLoading, setPerControlLoading] = useState<string | null>(
    null
  );

  const getStatusLabel = (status?: string) => {
    if (!status) return t('status-unknown', 'Unknown');
    const key = status.toLowerCase();
    return t(`task-statuses.${key}`, status);
  };

  const mappingEntry = getFrameworkMappings(controlId);
  const otherFrameworks = enabledFrameworks.filter(
    (f) => f !== currentFramework
  );

  const linkedTasks = tasks.filter((task) =>
    getCscControls(task.properties, currentFramework).includes(controlId)
  );
  const unlinkedTasks = tasks.filter(
    (task) =>
      !getCscControls(task.properties, currentFramework).includes(controlId)
  );

  const relationship = mappingEntry?.relationship;
  const relBadge = relationship ? RELATIONSHIP_BADGE[relationship] : null;

  // ── Cross-framework linking helpers ────────────────────────

  /** Check if a task is already linked to a specific control in a given framework */
  const isTaskLinkedTo = (task: Task, mappedControlId: string, fw: ISO) =>
    getCscControls(task.properties, fw).includes(mappedControlId);

  /** For each mapped control, compute which linked tasks are NOT yet linked to it */
  const mappedControlLinkStatus = (() => {
    if (!mappingEntry || linkedTasks.length === 0)
      return new Map<string, Task[]>();
    const result = new Map<string, Task[]>();
    for (const fw of otherFrameworks) {
      if (!canWriteFramework(fw)) continue;
      const mapped = mappingEntry.mappings[fw];
      if (!mapped) continue;
      for (const mappedId of mapped) {
        const unlinked = linkedTasks.filter(
          (task) => !isTaskLinkedTo(task, mappedId, fw)
        );
        result.set(`${fw}:${mappedId}`, unlinked);
      }
    }
    return result;
  })();

  /** Total count of unlinked (task, mapped-control) pairs across all frameworks */
  const totalUnlinkedPairs = (() => {
    let count = 0;
    for (const unlinked of mappedControlLinkStatus.values()) {
      count += unlinked.length;
    }
    return count;
  })();

  /** Collect all unlinked mapped controls for "Link All Mapped" */
  const getAllUnlinkedMapped = () => {
    const taskSet = new Map<number, Set<string>>();
    // group by (taskNumber, framework) → controlIds
    for (const [key, unlinkedTasks] of mappedControlLinkStatus) {
      if (unlinkedTasks.length === 0) continue;
      const [fw, mappedId] = key.split(':') as [ISO, string];
      for (const task of unlinkedTasks) {
        if (!taskSet.has(task.taskNumber))
          taskSet.set(task.taskNumber, new Set());
        taskSet.get(task.taskNumber)!.add(`${fw}:${mappedId}`);
      }
    }

    const controls: Array<{ controlId: string; framework: ISO }> = [];
    const seen = new Set<string>();
    for (const pairs of taskSet.values()) {
      for (const pair of pairs) {
        if (seen.has(pair)) continue;
        seen.add(pair);
        const [fw, cid] = pair.split(':') as [ISO, string];
        controls.push({ controlId: cid, framework: fw });
      }
    }

    const taskNumbers = [...taskSet.keys()];
    return { taskNumbers, controls };
  };

  /** Link all linked tasks to ALL unlinked mapped controls */
  const handleLinkAllMapped = async () => {
    if (readOnly) return;
    const { taskNumbers, controls } = getAllUnlinkedMapped();
    if (taskNumbers.length === 0 || controls.length === 0) return;
    setBulkLoading(true);
    try {
      await onBulkLinkMapped(taskNumbers, controls, controlId);
    } finally {
      setBulkLoading(false);
    }
  };

  /** Link all unlinked tasks to a specific mapped control */
  const handleLinkAllToControl = async (mappedControlId: string, fw: ISO) => {
    if (readOnly || !canWriteFramework(fw)) return;
    const key = `${fw}:${mappedControlId}`;
    const unlinked = mappedControlLinkStatus.get(key) ?? [];
    if (unlinked.length === 0) return;
    setPerControlLoading(key);
    try {
      await onBulkLinkMapped(
        unlinked.map((t) => t.taskNumber),
        [{ controlId: mappedControlId, framework: fw }],
        controlId
      );
    } finally {
      setPerControlLoading(null);
    }
  };

  /** Link a single task to a single mapped control */
  const handleLinkOneTask = async (
    taskNumber: number,
    mappedControlId: string,
    fw: ISO
  ) => {
    if (readOnly || !canWriteFramework(fw)) return;
    const key = `${fw}:${mappedControlId}`;
    setPerControlLoading(key);
    try {
      await onBulkLinkMapped(
        [taskNumber],
        [{ controlId: mappedControlId, framework: fw }],
        controlId
      );
    } finally {
      setPerControlLoading(null);
    }
  };

  const isAnyLoading = bulkLoading || perControlLoading !== null;

  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent
        className="right-0 left-auto top-0 bottom-0 mt-0 h-full w-full max-w-lg rounded-none border-l bg-white dark:bg-slate-800 [&>div:first-child]:hidden sm:rounded-l-lg"
        aria-label={t('csc-mapping.drawer.aria-label', 'Framework Mapping')}
      >
        <DrawerHeader className="flex flex-row items-start justify-between gap-3 border-b text-left">
          <div className="flex-1 min-w-0 text-left">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge className="font-mono font-bold" variant="secondary">
                {controlCode}
              </Badge>
              {relBadge && relationship && (
                <Badge variant={relBadge}>
                  {t(`csc-mapping.relationship.${relationship}`, relationship)}
                </Badge>
              )}
            </div>
            <DrawerTitle className="text-sm leading-snug line-clamp-2">
              {controlTitle}
            </DrawerTitle>
            {(() => {
              const req = t(
                `csc/${currentFramework}:controls.${controlId}.requirements`,
                ''
              );
              return req ? (
                <DrawerDescription className="text-xs mt-1 leading-snug">
                  {req}
                </DrawerDescription>
              ) : null;
            })()}
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isoValueToLabel(currentFramework)} ·{' '}
              {t('csc-mapping.drawer.subtitle', 'Cross-Framework Mappings')}
            </p>
          </div>
          <Button
            onClick={onClose}
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label={t('close', 'Close')}
          >
            <X className="h-4 w-4" />
          </Button>
        </DrawerHeader>

        <div className="flex-1 overflow-y-auto divide-y">
          {policies.length > 0 && (
            <section className="p-4" aria-labelledby="control-policies">
              <h3
                id="control-policies"
                className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                {t('documentation:control.policies-covering')}
              </h3>
              <ul className="mt-2 space-y-1">
                {policies.map((p) => (
                  <li key={p.id} className="text-sm">
                    <Link
                      href={`/teams/${slug}/documentation/${p.id}`}
                      className="text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      {p.title} ({versionLabel(p.version)})
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {guidance && (
            <section className="p-4">
              <details>
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t(
                    'csc-mapping.drawer.guidance-title',
                    'Implementation Guidance'
                  )}{' '}
                  ({guidance.code})
                </summary>
                <p className="text-xs mt-2 leading-snug whitespace-pre-line">
                  {guidance.guidance}
                </p>
                {guidance.evidence && (
                  <>
                    <h4 className="text-xs font-semibold mt-3">
                      {t(
                        'csc-mapping.drawer.evidence-title',
                        'Examples of Evidence'
                      )}
                    </h4>
                    <p className="text-xs mt-1 leading-snug whitespace-pre-line">
                      {guidance.evidence}
                    </p>
                  </>
                )}
              </details>
            </section>
          )}
          <section className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('csc-mapping.drawer.mappings-title', 'Mapped Controls')}
              </h3>
              {!readOnly &&
                linkedTasks.length > 0 &&
                totalUnlinkedPairs > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1.5"
                    disabled={isAnyLoading}
                    onClick={handleLinkAllMapped}
                  >
                    {bulkLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Link2 className="h-3 w-3" />
                    )}
                    {t('csc-mapping.drawer.link-all-mapped')}
                  </Button>
                )}
            </div>

            {!mappingEntry || otherFrameworks.length === 0 ? (
              <div className="text-center py-8 text-slate-500/70">
                <svg
                  className="w-10 h-10 mx-auto mb-2 opacity-30"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"
                  />
                </svg>
                <p className="text-sm font-medium">
                  {t('csc-mapping.drawer.no-mappings', 'No mappings available')}
                </p>
                <p className="text-xs mt-1">
                  {t(
                    'csc-mapping.drawer.no-mappings-hint',
                    'Enable more frameworks in Settings → Cybersecurity Settings'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {otherFrameworks.map((fw) => {
                  const mapped = mappingEntry.mappings[fw];
                  if (!mapped || mapped.length === 0) {
                    return (
                      <div
                        key={fw}
                        className="rounded-lg border overflow-hidden opacity-60"
                      >
                        <div className="flex items-center gap-2 px-3 py-2 bg-slate-100/60 dark:bg-slate-700/60">
                          <Badge variant="outline">{isoValueToLabel(fw)}</Badge>
                          <span className="text-xs text-slate-500 dark:text-slate-400 italic">
                            {t(
                              'csc-mapping.drawer.no-mapping-for-framework',
                              'No mapping'
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={fw} className="rounded-lg border overflow-hidden">
                      <div className="flex items-center gap-2 px-3 py-2 bg-slate-100/80">
                        <Badge variant="secondary">{isoValueToLabel(fw)}</Badge>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {mapped.length}{' '}
                          {t('csc-mapping.drawer.controls-count', 'control(s)')}
                        </span>
                      </div>
                      <div className="divide-y">
                        {mapped.map((mappedId) => {
                          const fwControls = frameworks[fw]?.controls ?? [];
                          const controlMeta = fwControls.find(
                            (c) => c.id === mappedId
                          );
                          const sectionId = controlMeta?.sectionId;

                          const code = t(
                            `csc/${fw}:controls.${mappedId}.code`,
                            mappedId
                          );
                          const controlName = t(
                            `csc/${fw}:controls.${mappedId}.control`,
                            ''
                          );
                          const requirements = t(
                            `csc/${fw}:controls.${mappedId}.requirements`,
                            ''
                          );
                          const sectionLabel = sectionId
                            ? t(
                                `csc/${fw}:sections.${sectionId}.label`,
                                sectionId
                              )
                            : '';

                          // Cross-framework linking info for this mapped control
                          const linkKey = `${fw}:${mappedId}`;
                          const unlinkedForControl =
                            mappedControlLinkStatus.get(linkKey) ?? [];
                          const linkedCount =
                            linkedTasks.length - unlinkedForControl.length;
                          const allLinked =
                            linkedTasks.length > 0 &&
                            unlinkedForControl.length === 0;
                          const isThisLoading = perControlLoading === linkKey;

                          return (
                            <div
                              key={mappedId}
                              className="px-3 py-2.5 hover:bg-slate-100/40 dark:hover:bg-slate-700/40 transition-colors"
                            >
                              <div className="flex items-start gap-2">
                                <Badge
                                  variant="outline"
                                  className="font-mono flex-shrink-0 mt-0.5"
                                >
                                  {code}
                                </Badge>
                                <div className="min-w-0 flex-1">
                                  {sectionLabel && (
                                    <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold leading-none mb-0.5">
                                      {sectionLabel}
                                    </p>
                                  )}
                                  {controlName && (
                                    <p className="text-xs font-semibold leading-snug">
                                      {code !== mappedId
                                        ? `${controlName}`
                                        : controlName}
                                    </p>
                                  )}
                                  {requirements && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                      {requirements}
                                    </p>
                                  )}

                                  {/* Cross-framework task-linking row */}
                                  {!readOnly &&
                                    canWriteFramework(fw) &&
                                    linkedTasks.length > 0 && (
                                      <div className="flex items-center gap-2 mt-1.5">
                                        {allLinked ? (
                                          <span className="inline-flex items-center gap-1 text-[11px] text-green-600 dark:text-green-400 font-medium">
                                            <Check className="h-3 w-3" />
                                            {t(
                                              'csc-mapping.drawer.all-tasks-linked'
                                            )}
                                          </span>
                                        ) : (
                                          <>
                                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                              {t(
                                                'csc-mapping.drawer.tasks-linked-count',
                                                {
                                                  linked: linkedCount,
                                                  total: linkedTasks.length,
                                                }
                                              )}
                                            </span>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-5 px-1.5 text-[11px] gap-1"
                                              disabled={isAnyLoading}
                                              onClick={() =>
                                                handleLinkAllToControl(
                                                  mappedId,
                                                  fw
                                                )
                                              }
                                            >
                                              {isThisLoading ? (
                                                <Loader2 className="h-3 w-3 animate-spin" />
                                              ) : (
                                                <Link2 className="h-3 w-3" />
                                              )}
                                              {unlinkedForControl.length === 1
                                                ? t(
                                                    'csc-mapping.drawer.link-task'
                                                  )
                                                : t(
                                                    'csc-mapping.drawer.link-tasks'
                                                  )}{' '}
                                              →
                                            </Button>
                                          </>
                                        )}
                                      </div>
                                    )}

                                  {/* Individual task links (expandable when multiple) */}
                                  {!readOnly &&
                                    canWriteFramework(fw) &&
                                    unlinkedForControl.length > 1 && (
                                      <div className="mt-1 space-y-0.5">
                                        {unlinkedForControl.map((task) => (
                                          <button
                                            key={task.id}
                                            disabled={isAnyLoading}
                                            onClick={() =>
                                              handleLinkOneTask(
                                                task.taskNumber,
                                                mappedId,
                                                fw
                                              )
                                            }
                                            className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors disabled:opacity-50"
                                          >
                                            <Link2 className="h-2.5 w-2.5 shrink-0" />
                                            <span className="font-mono">
                                              #{task.taskNumber}
                                            </span>
                                            <span className="truncate max-w-[160px]">
                                              {task.title}
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              {t('csc-mapping.drawer.linked-tasks', 'Linked Tasks')} (
              {linkedTasks.length})
            </h3>

            {linkedTasks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-4">
                {t(
                  'csc-mapping.drawer.no-linked-tasks',
                  'No tasks linked to this control yet.'
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {linkedTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-slate-100/60 dark:bg-slate-700/60 border"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/teams/${slug}/tasks/${task.taskNumber}`}
                          className="flex items-center gap-2 min-w-0 hover:underline"
                        >
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            #{task.taskNumber}
                          </span>
                          <span className="text-xs font-medium truncate">
                            {task.title}
                          </span>
                        </Link>
                      </div>
                      {task.status && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block capitalize">
                          {getStatusLabel(task.status)}
                        </span>
                      )}
                    </div>
                    <Badge
                      variant={TASK_STATUS_BADGE[task.status] ?? 'outline'}
                    >
                      {getStatusLabel(task.status)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && unlinkedTasks.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  {t(
                    'csc-mapping.drawer.link-task-label',
                    'Link an existing task to this control:'
                  )}
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {unlinkedTasks.map((task: any) => (
                    <button
                      key={task.id}
                      onClick={() =>
                        onLinkTask(task.taskNumber, controlId, currentFramework)
                      }
                      className={cn(
                        'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors text-left group',
                        'hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:hover:text-slate-100 flex-shrink-0">
                          #{task.taskNumber}
                        </span>
                        <span className="text-xs truncate group-hover:text-slate-900 dark:hover:text-slate-100">
                          {task.title}
                        </span>
                      </div>
                      <span className="text-xs text-slate-700 dark:text-slate-200 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                        {t('csc-mapping.drawer.link-btn', 'Link')} →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="px-4 py-3 border-t bg-slate-100/60 dark:bg-slate-700/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {t(
              'csc-mapping.drawer.footer-hint',
              'Mappings are based on enabled frameworks in Cybersecurity Settings.'
            )}
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
