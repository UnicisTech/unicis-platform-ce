import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useRouter } from 'next/router';
import type { NextPageWithLayout } from 'types';
import DocumentationList from '@/components/documentation/DocumentationList';
import { getTeamAccess } from '@/lib/teams';

const DocumentationPage: NextPageWithLayout = () => {
  const { query } = useRouter();
  return <DocumentationList slug={query.slug as string} />;
};

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  const { locale, req, res, query } = context;
  const access = await getTeamAccess(req, res, query);
  if (!access || !access.teamFeatures.policyHub) return { notFound: true };
  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, ['common', 'documentation'])
        : {}),
    },
  };
};

export default DocumentationPage;
