import { readFileSync } from 'fs';
import path from 'path';
import frameworks from '@/lib/csc/frameworks';
import { CSC_FRAMEWORK_TO_NAME } from '@/lib/csc/csc-frameworks';
import { CSC_STATUSES, type CscStatus } from '@/lib/csc/csc-statuses';
import { getTeamCscIso, getTeamCscStatuses } from '@/lib/properties';
import { ISO_VALUES, type ISO } from 'types/csc';
import type { PortalFrameworkStatus } from './dto';
import { mapCscStatusToMark } from './status';

type ControlText = Record<string, { code?: string; control?: string }>;
type Catalogue = {
  controls: ControlText;
  sections: Record<string, { label?: string }>;
};

const textCache = new Map<string, Catalogue>();

/** Control reference and title from the framework catalogue (public standards text). */
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

const loadControlText = (iso: ISO, locale: string): Catalogue => {
  // Both parts become file names: refuse anything that is not a plain token.
  if (
    !SAFE_SEGMENT.test(locale) ||
    !(ISO_VALUES as readonly string[]).includes(iso)
  ) {
    return { controls: {}, sections: {} };
  }
  const cacheKey = `${locale}:${iso}`;
  const cached = textCache.get(cacheKey);
  if (cached) return cached;
  for (const lng of [locale, 'en']) {
    try {
      // The locale and framework values are validated against an allow-list before use.
      // bearer:disable javascript_lang_path_traversal
      const file = path.join(
        process.cwd(),
        'locales',
        lng,
        'csc',
        `${iso}.json`
      );
      const json = JSON.parse(readFileSync(file, 'utf8')) as Partial<Catalogue>;
      const catalogue = {
        controls: json.controls ?? {},
        sections: json.sections ?? {},
      };
      textCache.set(cacheKey, catalogue);
      return catalogue;
    } catch {
      // fall through to the next locale
    }
  }
  const empty = { controls: {}, sections: {} };
  textCache.set(cacheKey, empty);
  return empty;
};

const isIso = (value: string): value is ISO =>
  (ISO_VALUES as readonly string[]).includes(value);

const toStatus = (value: unknown): CscStatus =>
  (CSC_STATUSES as readonly string[]).includes(value as string)
    ? (value as CscStatus)
    : 'unknown';

/**
 * Projects CSC statuses of the selected frameworks that the team has also
 * activated. Raw statuses are mapped to marks here and never leave this file.
 */
export const projectControlStatus = (
  teamProperties: unknown,
  selectedKeys: string[],
  locale = 'en'
): PortalFrameworkStatus[] => {
  const activated = new Set<string>(getTeamCscIso(teamProperties));
  const result: PortalFrameworkStatus[] = [];

  for (const key of selectedKeys) {
    if (!isIso(key) || !activated.has(key)) continue;
    const framework = frameworks[key];
    if (!framework) continue;

    const statuses = getTeamCscStatuses(teamProperties, key);
    const { controls: text, sections } = loadControlText(key, locale);
    const totals = { ok: 0, notOk: 0, notApplicable: 0 };

    const controls = framework.controls.map((control) => {
      const mark = mapCscStatusToMark(toStatus(statuses[control.id]));
      if (mark === 'OK') totals.ok += 1;
      else if (mark === 'NOT_OK') totals.notOk += 1;
      else totals.notApplicable += 1;
      const entry = text[control.id];
      const title = entry?.control?.trim();
      // Section names are theme headings of the catalogue, shown for every framework
      const section = sections[control.sectionId]?.label?.trim();
      return {
        ref: entry?.code?.trim() || control.id,
        ...(title ? { title } : {}),
        ...(section ? { section } : {}),
        mark,
      };
    });

    result.push({
      frameworkKey: key,
      frameworkName: CSC_FRAMEWORK_TO_NAME[key],
      totals,
      controls,
    });
  }
  return result;
};
