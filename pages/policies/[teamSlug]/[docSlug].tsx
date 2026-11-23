import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useTranslation } from 'next-i18next';
import PublicShell, {
  PublicCard,
  SafeHtml,
} from '@/components/documentation/PublicShell';
import { resolveLocale } from '@/lib/documentation/consent';
import { renderMarkdownSafe } from '@/lib/documentation/render';
import { getPublicDocumentation } from 'models/documentation-share';

type Props = {
  teamName: string;
  title: string;
  version: number;
  html: string;
  lang: string;
  publishedAt: string | null;
};

/** Stable public page (visibility PUBLIC): current published revision only, no acknowledgement data. */
const PublicPolicyPage = ({
  teamName,
  title,
  version,
  html,
  lang,
  publishedAt,
}: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  return (
    <PublicShell branded lang={lang} title={`${title} · ${teamName}`}>
      <PublicCard label={title}>
        <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            {teamName}
          </p>
          <h1 className="text-[20px] font-semibold text-slate-900 dark:text-slate-100 break-words">
            {title}
          </h1>
          <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
            {t('documentation:public.version', { version })}
            {publishedAt
              ? ` · ${new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(publishedAt))}`
              : ''}
          </p>
        </header>
        <div className="px-4 sm:px-6 py-4">
          <SafeHtml html={html} />
        </div>
      </PublicCard>
    </PublicShell>
  );
};

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  const doc = await getPublicDocumentation(
    String(context.params?.teamSlug),
    String(context.params?.docSlug)
  );
  if (!doc) return { notFound: true };
  const lang = resolveLocale(context.locale);
  return {
    props: {
      teamName: doc.teamName,
      title: doc.title,
      version: doc.version,
      html: renderMarkdownSafe(doc.content),
      lang,
      publishedAt: doc.publishedAt,
      ...(await serverSideTranslations(lang, ['common', 'documentation'])),
    },
  };
};

PublicPolicyPage.getLayout = (page: React.ReactElement) => page;

export default PublicPolicyPage;
