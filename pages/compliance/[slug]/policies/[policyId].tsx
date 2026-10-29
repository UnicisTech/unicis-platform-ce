import type { GetServerSidePropsContext } from 'next';
import Link from 'next/link';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useTranslation } from 'next-i18next';
import PublicShell, {
  PublicCard,
  SafeHtml,
} from '@/components/documentation/PublicShell';
import { pickPortalLanguage } from '@/lib/compliance-portal/language';
import PoweredBy from '@/components/compliance-portal/PoweredBy';
import ThemeSwitcher from '@/components/compliance-portal/ThemeSwitcher';
import LanguageSwitcher from '@/components/compliance-portal/LanguageSwitcher';
import { renderMarkdownSafe } from '@/lib/documentation/render';
import { allowPublicRequest } from '@/lib/compliance-portal/limit';
import { getPublicPortalPolicy } from 'models/compliance-portal';

type Props = {
  slug: string;
  teamName: string;
  title: string;
  version: string;
  html: string;
  lang: string;
  publishedAt: string | null;
};

/** Rendered current published version only: HTML, no download, no drafts or old versions. */
const PortalPolicy = ({
  slug,
  teamName,
  title,
  version,
  html,
  lang,
  publishedAt,
}: Props) => {
  const { t } = useTranslation('compliance-portal');
  return (
    <PublicShell lang={lang} title={`${title} · ${teamName}`} noindex wide>
      <div className="mb-3 flex items-center justify-between gap-3">
        <Link
          href={`/compliance/${slug}?lang=${lang}`}
          className="text-[12px] text-sky-700 dark:text-sky-300 hover:underline"
        >
          {t('back')}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <LanguageSwitcher lang={lang} />
          <ThemeSwitcher />
        </div>
      </div>
      <PublicCard label={title}>
        <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            {teamName}
          </p>
          <h1 className="text-[20px] font-semibold text-slate-900 dark:text-slate-100 break-words">
            {title}
          </h1>
          <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
            {version}
            {publishedAt
              ? ` · ${new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(publishedAt))}`
              : ''}
          </p>
        </header>
        <div className="px-4 sm:px-6 py-4">
          <SafeHtml html={html} />
        </div>
      </PublicCard>
      <PoweredBy className="pt-4" />
    </PublicShell>
  );
};

export const getServerSideProps = async ({
  params,
  query,
  req,
  res,
  locale,
}: GetServerSidePropsContext) => {
  if (!(await allowPublicRequest(req))) {
    res.statusCode = 429;
    return { notFound: true };
  }
  const slug = String(params?.slug);
  const doc = await getPublicPortalPolicy(slug, String(params?.policyId));
  if (!doc) return { notFound: true };
  const lang = pickPortalLanguage(req, query.lang, locale);
  return {
    props: {
      slug,
      teamName: doc.teamName,
      title: doc.title,
      version: doc.version,
      html: renderMarkdownSafe(doc.content),
      lang,
      publishedAt: doc.publishedAt,
      ...(await serverSideTranslations(lang, ['common', 'compliance-portal'])),
    },
  };
};

PortalPolicy.getLayout = (page: React.ReactElement) => page;

export default PortalPolicy;
