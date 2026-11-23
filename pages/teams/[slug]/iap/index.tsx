import { IapDashboard } from '@/components/interfaces/iap';
import { Error, Loading } from '@/components/shared';
import useIap from 'hooks/useIAP';
import useTeam from 'hooks/useTeam';
import useTeams from 'hooks/useTeams';
import useCanAccess from 'hooks/useCanAccess';
import { GetServerSidePropsContext } from 'next';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useRouter } from 'next/router';

const IAP = () => {
  const { t } = useTranslation('common');
  const router = useRouter();
  const { isLoading, isError, team } = useTeam();
  const {
    categories,
    teamCourses,
    isLoading: isIapDataLoading,
    isError: isIapError,
  } = useIap(false, team?.slug);
  const {
    teams,
    isLoading: isTeamsLoading,
    isError: isTeamsError,
  } = useTeams();

  const { canAccess } = useCanAccess(team?.slug);

  if (isLoading || isIapDataLoading || isTeamsLoading) {
    return <Loading />;
  }

  if (!isLoading && !canAccess('iap_course', ['update'])) {
    return <Error message={t('errors.forbiddenResource')} />;
  }

  if (isError || isIapError || isTeamsError) {
    return (
      <Error
        message={
          isError?.message || isIapError?.message || isTeamsError?.message
        }
      />
    );
  }

  if (!team || !teams) {
    return <Error message={t('errors.teamNotFound')} />;
  }

  if (!teamCourses || !categories) {
    return <Error message={t('errors.iapNoData')} />;
  }

  return (
    <>
      <div className="space-y-6">
        <IapDashboard
          teamCourses={teamCourses}
          categories={categories}
          onAddCourse={
            canAccess('iap_course', ['update'])
              ? () => router.push(`/teams/${team.slug}/iap/admin`)
              : undefined
          }
        />
      </div>
    </>
  );
};

export async function getServerSideProps({
  locale,
}: GetServerSidePropsContext) {
  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, [
            'documentation',
            'common',
            'iap',
          ])
        : {}),
    },
  };
}

export default IAP;
