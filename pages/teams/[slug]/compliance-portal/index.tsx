import type { GetServerSidePropsContext } from 'next';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { Error, Loading } from '@/components/shared';
import { TeamTab } from '@/components/team';
import PortalSettings from '@/components/compliance-portal/PortalSettings';
import useTeam from 'hooks/useTeam';
import { getTeamAccess } from '@/lib/teams';

const CompliancePortalSettings = ({ teamFeatures }) => {
  const { t } = useTranslation('common');
  const { isLoading, isError, team } = useTeam();

  if (isLoading) return <Loading />;
  if (isError) return <Error message={isError.message} />;
  if (!team) return <Error message={t('errors.teamNotFound')} />;

  return (
    <>
      <TeamTab
        activeTab="compliance-portal"
        team={team}
        teamFeatures={teamFeatures}
      />
      <PortalSettings slug={team.slug} />
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;
  const access = await getTeamAccess(req, res, query);
  if (!access) return { notFound: true };

  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, [
            'common',
            'documentation',
            'compliance-portal',
          ])
        : {}),
      teamFeatures: access.teamFeatures,
    },
  };
}

export default CompliancePortalSettings;
