/** @jest-environment node */
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../../..');
const LOCALES = ['en', 'fr', 'de', 'es', 'it', 'ja', 'pt'];

const flatten = (
  obj: Record<string, unknown>,
  prefix = ''
): Record<string, string> =>
  Object.entries(obj).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object')
      Object.assign(acc, flatten(v as Record<string, unknown>, key));
    else acc[key] = String(v);
    return acc;
  }, {});

const load = (locale: string) =>
  flatten(
    JSON.parse(
      fs.readFileSync(
        path.join(root, 'locales', locale, 'compliance-portal.json'),
        'utf8'
      )
    )
  );

describe('compliance-portal locales', () => {
  const en = load('en');
  it.each(LOCALES)(
    '%s has exactly the English keys with non-empty values',
    (locale) => {
      const t = load(locale);
      expect(Object.keys(t).sort()).toEqual(Object.keys(en).sort());
      for (const v of Object.values(t)) expect(v.trim()).not.toBe('');
    }
  );
  it.each(LOCALES)('%s keeps interpolation placeholders', (locale) => {
    const t = load(locale);
    for (const [k, v] of Object.entries(en)) {
      const vars = v.match(/{{\w+}}/g) ?? [];
      for (const variable of vars) expect(t[k]).toContain(variable);
    }
  });
});
