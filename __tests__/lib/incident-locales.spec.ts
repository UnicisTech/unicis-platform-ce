import { readFileSync } from 'fs';
import path from 'path';

const locales = ['en', 'fr', 'de', 'es', 'it', 'ja', 'pt'];
const catalog = (locale: string, namespace: string) =>
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), 'locales', locale, `${namespace}.json`),
      'utf8'
    )
  );
const flatten = (
  value: Record<string, unknown>,
  prefix = ''
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) =>
      typeof item === 'string'
        ? [[`${prefix}${key}`, item]]
        : Object.entries(
            flatten(item as Record<string, unknown>, `${prefix}${key}.`)
          )
    )
  );
const english = flatten(catalog('en', 'incident'));
const commonKeys = [
  'incident-management',
  'incident',
  'incident-report',
  'incident-created',
  'incident-updated',
  'incident-deleted',
  'incident-has-not-been-created-for-this-task',
  'view-incident-management',
  'incident-audit-logs',
  'dashboard.banner.open-incidents_one',
  'dashboard.banner.open-incidents_other',
  'pagination.label',
  'pagination.previous',
  'pagination.next',
];
const placeholders = (value: string) =>
  (value.match(/\{\{\w+\}\}/g) ?? []).sort();

it.each(locales)(
  '%s has every incident key and preserves interpolation parameters',
  (locale) => {
    const translated = flatten(catalog(locale, 'incident'));
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    for (const [key, text] of Object.entries(translated)) {
      expect(text.trim()).not.toBe('');
      expect(placeholders(text)).toEqual(placeholders(english[key]));
    }
    if (locale !== 'en')
      expect(
        Object.keys(translated).filter(
          (key) => translated[key] !== english[key]
        ).length
      ).toBeGreaterThan(Object.keys(english).length * 0.8);
  }
);

it.each(locales)(
  '%s resolves common labels and incident count plurals without English fallback',
  async (locale) => {
    const common = catalog(locale, 'common');
    for (const key of commonKeys) {
      expect(typeof common[key]).toBe('string');
      expect(common[key].trim()).not.toBe('');
      expect(placeholders(common[key])).toEqual(
        placeholders(catalog('en', 'common')[key])
      );
    }
    const instance = jest.requireActual('i18next').createInstance();
    await instance.init({
      lng: locale,
      fallbackLng: false,
      resources: {
        [locale]: { common, incident: catalog(locale, 'incident') },
      },
      defaultNS: 'common',
      interpolation: { escapeValue: false },
    });
    for (const count of [1, 2]) {
      const message = instance.t('dashboard.banner.open-incidents', { count });
      expect(message).not.toBe('dashboard.banner.open-incidents');
      expect(message).toContain(String(count));
      expect(message).not.toContain('{{');
    }
    for (const key of Object.keys(english))
      expect(instance.t(`incident:${key}`)).not.toBe(key);
  }
);
