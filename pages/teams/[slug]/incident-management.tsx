import type {
  GetServerSidePropsContext,
  InferGetServerSidePropsType,
} from 'next';
import type { NextPageWithLayout } from 'types';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { getTeamAccess } from '@/lib/teams';
import { isAllowed } from 'models/user';
import IncidentManagementDashboard from '@/components/interfaces/incident-management/Dashboard';

const IncidentManagement: NextPageWithLayout<
  InferGetServerSidePropsType<typeof getServerSideProps>
> = () => <IncidentManagementDashboard />;

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  try {
    const access = await getTeamAccess(context.req, context.res, context.query);
    if (
      !access ||
      !access.teamFeatures.incidentManagement ||
      !isAllowed(access.teamMember.role, 'incident', 'read')
    )
      return { notFound: true as const };
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2025'
    )
      return { notFound: true as const };
    throw error;
  }
  return {
    props: {
      ...(await serverSideTranslations(context.locale ?? 'en', [
        'common',
        'incident',
      ])),
    },
  };
};

export default IncidentManagement;
