import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useRouter } from 'next/router';
import type { NextPageWithLayout } from 'types';
import DocumentationList from '@/components/documentation/DocumentationList';
import { getTeamAccess } from '@/lib/teams';
import { canReadPolicyHub } from '@/lib/documentation/license';

const DocumentationPage: NextPageWithLayout<{ teamId: string }> = ({
  teamId,
}) => {
  const { query } = useRouter();
  return <DocumentationList slug={query.slug as string} teamId={teamId} />;
};

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  const { locale, req, res, query } = context;
  const access = await getTeamAccess(req, res, query);
  if (
    !access ||
    !(await canReadPolicyHub(access.teamMember, access.teamFeatures.policyHub))
  )
    return { notFound: true };
  return {
    props: {
      teamId: access.team.id,
      ...(locale
        ? await serverSideTranslations(locale, ['common', 'documentation'])
        : {}),
    },
  };
};

export default DocumentationPage;
