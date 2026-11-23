import type { GetServerSidePropsContext } from 'next';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import useSWR from 'swr';
import { Error, Loading } from '@/components/shared';
import PortalPage from '@/components/compliance-portal/PortalPage';
import type { PortalView } from '@/lib/compliance-portal/dto';
import fetcher from '@/lib/fetcher';
import { useCompliancePortal } from '@/hooks/useCompliancePortal';
import { getTeamAccess } from '@/lib/teams';
import type { ApiResponse } from 'types';

/** Admin preview: the exact public rendering, available while the portal is disabled. */
const PortalPreview = ({ slug, lang }: { slug: string; lang: string }) => {
  const { t } = useTranslation('compliance-portal');
  const { data, error, isLoading } = useSWR<ApiResponse<PortalView>>(
    `/api/teams/${slug}/compliance-portal/preview?locale=${lang}`,
    fetcher
  );

  const { settings } = useCompliancePortal(slug);

  if (isLoading) return <Loading />;
  if (error) return <Error message={error.message} />;
  if (!data?.data) return null;

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href={`/teams/${slug}/compliance-portal`}
        className="mb-3 inline-block text-[12px] text-sky-700 dark:text-sky-300 hover:underline"
      >
        {t('back-to-settings')}
      </Link>
      <PortalPage
        view={data.data}
        slug={settings?.portal?.portalSlug ?? ''}
        lang={lang}
        preview
        live={!!settings?.portal?.enabled && !!settings.entitled}
      />
    </div>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;
  const access = await getTeamAccess(req, res, query);
  if (!access) return { notFound: true };
  const lang = locale ?? 'en';
  return {
    props: {
      slug: access.team.slug,
      lang,
      ...(await serverSideTranslations(lang, [
        'common',
        'compliance-portal',
        'rpa',
      ])),
    },
  };
}

export default PortalPreview;
