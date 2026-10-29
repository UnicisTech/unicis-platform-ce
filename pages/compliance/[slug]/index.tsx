import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import PublicShell from '@/components/documentation/PublicShell';
import PortalPage from '@/components/compliance-portal/PortalPage';
import type { PortalView } from '@/lib/compliance-portal/dto';
import { pickPortalLanguage } from '@/lib/compliance-portal/language';
import ThemeSwitcher from '@/components/compliance-portal/ThemeSwitcher';
import LanguageSwitcher from '@/components/compliance-portal/LanguageSwitcher';
import { allowPublicRequest } from '@/lib/compliance-portal/limit';
import { resolvePublicPortal } from 'models/compliance-portal';

type Props = { view: PortalView; slug: string; lang: string };

const PublicPortal = ({ view, slug, lang }: Props) => (
  <PublicShell
    lang={lang}
    title={`${view.team.name} · Compliance`}
    noindex
    wide
  >
    <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
      <LanguageSwitcher lang={lang} />
      <ThemeSwitcher />
    </div>
    <PortalPage view={view} slug={slug} lang={lang} />
  </PublicShell>
);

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
  const lang = pickPortalLanguage(req, query.lang, locale);
  const portal = await resolvePublicPortal(slug, lang);
  if (!portal) return { notFound: true };
  return {
    props: {
      view: JSON.parse(JSON.stringify(portal.view)),
      slug,
      lang,
      ...(await serverSideTranslations(lang, [
        'common',
        'compliance-portal',
        'rpa',
      ])),
    },
  };
};

PublicPortal.getLayout = (page: React.ReactElement) => page;

export default PublicPortal;
