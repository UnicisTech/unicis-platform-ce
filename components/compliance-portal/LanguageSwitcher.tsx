import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import {
  PORTAL_LANGUAGES,
  languageName,
} from '@/lib/compliance-portal/language';

/** Public pages: reloads the same page with `?lang=`, no cookie or tracking. */
const LanguageSwitcher = ({ lang }: { lang: string }) => {
  const { t } = useTranslation('compliance-portal');
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300">
      <span>{t('language', { defaultValue: 'Language' })}</span>
      <select
        value={lang}
        onChange={(e) => {
          router.push({
            pathname: router.pathname,
            query: { ...router.query, lang: e.target.value },
          });
        }}
        className="min-h-[40px] rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] dark:border-slate-600 dark:bg-slate-800"
      >
        {PORTAL_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {languageName(code)}
          </option>
        ))}
      </select>
    </label>
  );
};

export default LanguageSwitcher;
