import type { Task } from 'types';
import { getIncidentReport } from '@/lib/properties/selectors';
import { isOpenIncidentStatus } from './helpers';

/** Incident workflow status is independent of the linked task's status. */
export function getOpenIncidentSummary(tasks: readonly Task[]) {
  let count = 0;
  let hasCritical = false;
  for (const task of tasks) {
    const report = getIncidentReport(task.properties);
    if (!report || !isOpenIncidentStatus(report.Status)) continue;
    count++;
    if (report.Severity === 'critical') hasCritical = true;
  }
  return { count, hasCritical };
}
