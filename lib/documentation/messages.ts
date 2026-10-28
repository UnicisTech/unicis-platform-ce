import fs from 'fs';
import path from 'path';
import { resolveLocale } from './consent';

type Messages = Record<string, unknown>;
const cache = new Map<string, Messages>();

const load = (locale: string): Messages => {
  const cached = cache.get(locale);
  if (cached) return cached;
  let messages: Messages = {};
  try {
    messages = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), 'locales', locale, 'documentation.json'),
        'utf8'
      )
    );
  } catch {
    messages = {};
  }
  cache.set(locale, messages);
  return messages;
};

const lookup = (messages: Messages, key: string) =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Messages)[part] : undefined,
      messages
    );

/**
 * Server-side translation from the `documentation` namespace, falling back to
 * English. Used for notification text, emails and exports (spec 11, 13).
 */
export const translateDoc = (
  locale: string | null | undefined,
  key: string,
  vars: Record<string, string | number> = {}
) => {
  const l = resolveLocale(locale);
  const raw = lookup(load(l), key) ?? lookup(load('en'), key) ?? key;
  return String(raw).replace(/\{\{(\w+)\}\}/g, (_, name) =>
    vars[name] !== undefined ? String(vars[name]) : ''
  );
};
