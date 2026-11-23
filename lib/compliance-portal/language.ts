import type { IncomingMessage } from 'http';
import { DOCUMENTATION_LOCALES } from '@/lib/documentation/constants';
import { resolveLocale } from '@/lib/documentation/consent';

export const PORTAL_LANGUAGES: readonly string[] = DOCUMENTATION_LOCALES;

const NAMES: Record<string, string> = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  ja: '日本語',
  pt: 'Português',
};
export const languageName = (code: string) => NAMES[code] ?? code;

/** Explicit `?lang=` wins, then a non-default URL locale, then Accept-Language, then English. */
export const pickPortalLanguage = (
  req: Pick<IncomingMessage, 'headers'>,
  queryLang: unknown,
  locale?: string
) => {
  if (typeof queryLang === 'string' && PORTAL_LANGUAGES.includes(queryLang)) {
    return queryLang;
  }
  if (locale && locale !== 'en') return resolveLocale(locale);
  const accepted = (req.headers['accept-language'] ?? '')
    .split(',')
    .map((part) => part.split(';')[0].trim().slice(0, 2).toLowerCase())
    .find((code) => PORTAL_LANGUAGES.includes(code));
  return resolveLocale(accepted);
};
