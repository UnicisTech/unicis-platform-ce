/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import { DOCUMENTATION_TEMPLATES } from '../../../constants/documentationTemplates';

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
        path.join(root, 'locales', locale, 'documentation.json'),
        'utf8'
      )
    )
  );

const walk = (dir: string, out: string[] = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?)$/.test(entry.name)) out.push(full);
  }
  return out;
};

describe('documentation namespace (spec 13, acceptance 28)', () => {
  const en = load('en');

  it.each(LOCALES)('%s has every key of the English file', (locale) => {
    const keys = Object.keys(load(locale));
    expect(Object.keys(en).filter((k) => !keys.includes(k))).toEqual([]);
    expect(keys.filter((k) => !(k in en))).toEqual([]);
  });

  it.each(LOCALES)(
    '%s has no empty values and keeps every placeholder',
    (locale) => {
      const strings = load(locale);
      for (const [key, value] of Object.entries(strings)) {
        expect(value.trim()).not.toBe('');
        const placeholders = (en[key].match(/\{\{\w+\}\}/g) ?? []).sort();
        expect((value.match(/\{\{\w+\}\}/g) ?? []).sort()).toEqual(
          placeholders
        );
      }
    }
  );

  it('every literal documentation key used in code exists (no raw keys on screen)', () => {
    const files = ['components', 'pages', 'hooks', 'lib', 'models'].flatMap(
      (d) => walk(path.join(root, d))
    );
    const missing: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const m of source.matchAll(
        /\bt\(\s*['"`]documentation:([A-Za-z0-9_.-]+)['"`]/g
      )) {
        if (!(m[1] in en))
          missing.push(`${path.relative(root, file)}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every template and notification label has a translation', () => {
    for (const tpl of DOCUMENTATION_TEMPLATES)
      expect(en[tpl.nameKey]).toBeTruthy();
    for (const locale of LOCALES) {
      const common = JSON.parse(
        fs.readFileSync(
          path.join(root, 'locales', locale, 'common.json'),
          'utf8'
        )
      );
      expect(common.notifications.types['doc-approval-requested']).toBeTruthy();
      expect(common.notifications.types['doc-ack-pending']).toBeTruthy();
    }
  });
});
