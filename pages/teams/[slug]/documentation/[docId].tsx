import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useRouter } from 'next/router';
import type { NextPageWithLayout } from 'types';
import DocumentationEditorView from '@/components/documentation/DocumentationEditorView';
import { getTeamAccess } from '@/lib/teams';
import { canReadPolicyHub } from '@/lib/documentation/license';

const DocumentationDetailPage: NextPageWithLayout<{ teamId: string }> = ({
  teamId,
}) => {
  const { query } = useRouter();
  return (
    <DocumentationEditorView
      key={query.docId as string}
      slug={query.slug as string}
      docId={query.docId as string}
      teamId={teamId}
    />
  );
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

export default DocumentationDetailPage;
