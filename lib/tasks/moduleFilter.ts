import { hasTaskModule, isTaskModuleKey } from '@/lib/properties';

/**
 * Policy Lifecycle Management is not stored in task properties: a task belongs
 * to it when at least one document is linked to the task.
 */
export const documentationModuleKey = 'plm';

/** True when at least one document is linked to the task. */
export const hasLinkedDocument = (
  taskId: number,
  documentCounts: Record<string, number>
): boolean => (documentCounts[taskId] ?? 0) > 0;

/** True when no module is selected or the task belongs to any selected one. */
export const matchesModuleFilter = (
  task: { id: number; properties: unknown },
  selectedModules: string[],
  documentCounts: Record<string, number>
): boolean =>
  !selectedModules.length ||
  selectedModules.some((mod) => {
    if (mod === documentationModuleKey) {
      return hasLinkedDocument(task.id, documentCounts);
    }
    return isTaskModuleKey(mod) && hasTaskModule(task.properties, mod);
  });
