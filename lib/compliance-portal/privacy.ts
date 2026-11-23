import { getRpaProcedure } from '@/lib/properties';
import type { PortalPrivacy } from './dto';
import { cleanText } from './normalize';
import type { RopaTaskInput } from './subprocessors';

const KEY = /^[a-z0-9_-]{1,60}$/i;
const MAX_RETENTION = 8;

const addKeys = (target: Set<string>, values: unknown) => {
  if (!Array.isArray(values)) return;
  for (const v of values) {
    if (typeof v === 'string' && KEY.test(v) && v !== 'none') target.add(v);
  }
};

/**
 * Aggregates RoPA into a public privacy summary: which categories of personal
 * data and data subjects are processed, special categories, and retention
 * periods. Values are deduplicated across records; no record, purpose or
 * recipient is carried over.
 */
export const projectPrivacy = (tasks: RopaTaskInput[]): PortalPrivacy => {
  const categories = new Set<string>();
  const subjects = new Set<string>();
  const special = new Set<string>();
  const retention = new Set<string>();

  for (const task of tasks) {
    const rpa = getRpaProcedure(task.properties);
    if (!rpa) continue;
    const dataStep = rpa[1];
    addKeys(categories, dataStep?.category);
    addKeys(subjects, dataStep?.datasubject);
    addKeys(special, dataStep?.specialcategory);
    const period = cleanText(dataStep?.retentionperiod, 120);
    if (period) retention.add(period);
  }

  return {
    dataCategories: [...categories].sort(),
    dataSubjects: [...subjects].sort(),
    specialCategories: [...special].sort(),
    retention: [...retention].sort().slice(0, MAX_RETENTION),
  };
};
