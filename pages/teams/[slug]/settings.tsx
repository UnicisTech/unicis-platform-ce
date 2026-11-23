import { Error, Loading } from '@/components/shared';
import { AccessControl } from '@/components/shared/AccessControl';
import {
  RemoveTeam,
  TeamSettings,
  TeamTab,
  CSCSettings,
  TaskRecurrencesSettings,
} from '@/components/team';
import useTeam from 'hooks/useTeam';
import type { GetServerSidePropsContext } from 'next';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { getTeamAccess } from '@/lib/teams';
import TeamLicenseSettings from '@/components/team/TeamLicenseSettings';

const Settings = ({ teamFeatures, licenseAdminTeamId }) => {
  const { t } = useTranslation('common');
  const { isLoading, isError, team } = useTeam();

  if (isLoading) {
    return <Loading />;
  }

  if (isError) {
    return <Error message={isError.message} />;
  }

  if (!team) {
    return <Error message={t('errors.teamNotFound')} />;
  }

  return (
    <>
      <TeamTab activeTab="settings" team={team} teamFeatures={teamFeatures} />
      <div className="space-y-6">
        <TeamSettings team={team} />
        {licenseAdminTeamId === team.id && (
          <TeamLicenseSettings
            key={team.id}
            teamId={team.id}
            teamSlug={team.slug}
          />
        )}
        <CSCSettings team={team} />
        <AccessControl resource="task" actions={['read']} slug={team.slug}>
          <TaskRecurrencesSettings team={team} />
        </AccessControl>
        <AccessControl resource="team" actions={['delete']} slug={team.slug}>
          <RemoveTeam team={team} />
        </AccessControl>
      </div>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;

  const access = await getTeamAccess(req, res, query);

  if (!access) {
    return {
      notFound: true,
    };
  }

  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, [
            'common',
            'documentation',
            'license',
          ])
        : {}),
      teamFeatures: access.teamFeatures,
      licenseAdminTeamId:
        access.teamMember.role === 'ADMIN' ? access.team.id : null,
    },
  };
}

export default Settings;
