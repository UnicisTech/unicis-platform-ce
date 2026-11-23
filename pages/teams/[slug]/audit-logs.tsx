import {
  Error as ErrorMessage,
  Loading,
  ManagementCard,
  ManagementCardContent,
} from '@/components/shared';
import { TeamTab } from '@/components/team';
import env from '@/lib/env';
import { inferSSRProps } from '@/lib/inferSSRProps';
import { getViewerToken } from '@/lib/retraced';
import { getSession } from '@/lib/session';
import { getAuditMembership } from '@/lib/audit/access';
import { isAllowed } from '@/lib/permissions';
import useAuditAccess from '@/hooks/useAuditAccess';
import useCanAccess from 'hooks/useCanAccess';
import useTeam from 'hooks/useTeam';
import { GetServerSidePropsContext } from 'next';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import dynamic from 'next/dynamic';
import type { NextPageWithLayout } from 'types';

interface RetracedEventsBrowserProps {
  host: string;
  auditLogToken: string;
  header: string;
}

const RetracedEventsBrowser = dynamic<RetracedEventsBrowserProps>(
  () => import('@retracedhq/logs-viewer'),
  {
    ssr: false,
  }
);

const Events: NextPageWithLayout<inferSSRProps<typeof getServerSideProps>> = ({
  auditLogToken,
  retracedHost,
  error,
  teamFeatures,
  auditTeamId,
}) => {
  const { t } = useTranslation('common');
  const { isLoading, isError, team } = useTeam();
  const { canAccess } = useCanAccess(team?.slug);
  const matchesTeam = !!team && team.id === auditTeamId;
  const {
    canRecord,
    isLoading: accessLoading,
    error: accessError,
  } = useAuditAccess(
    matchesTeam ? team.id : undefined,
    matchesTeam ? team.slug : undefined
  );

  if (isLoading) {
    return <Loading />;
  }

  if (isError || error) {
    return (
      <ErrorMessage
        message={
          isError?.message || t(error?.message || 'audit-history-unavailable')
        }
      />
    );
  }

  if (!team) {
    return <ErrorMessage message={t('errors.teamNotFound')} />;
  }

  return (
    <>
      <TeamTab activeTab="audit-logs" team={team} teamFeatures={teamFeatures} />
      <ManagementCard>
        <ManagementCardContent className="p-4">
          {matchesTeam &&
            canAccess('team_audit_log', ['read']) &&
            auditLogToken && (
              <>
                {(accessLoading || accessError || !canRecord) && (
                  <p
                    role="status"
                    className="mb-4 text-sm text-muted-foreground"
                  >
                    {accessLoading
                      ? t('loading')
                      : accessError
                        ? t('audit-access-unavailable')
                        : t('audit-recording-paused')}
                  </p>
                )}
                <RetracedEventsBrowser
                  key={auditTeamId}
                  host={`${retracedHost}/viewer/v1`}
                  auditLogToken={auditLogToken}
                  header={t('audit-logs')}
                />
              </>
            )}
        </ManagementCardContent>
      </ManagementCard>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;
  res.setHeader('Cache-Control', 'private, no-store');
  if (!env.teamFeatures.auditLog) return { notFound: true as const };
  const session = await getSession(req, res);
  const slug = query.slug;
  if (
    !session?.user?.id ||
    typeof slug !== 'string' ||
    !slug ||
    slug.length > 256
  )
    return { notFound: true as const };
  const member = await getAuditMembership(session.user.id, slug);
  if (!member || !isAllowed(member.role, 'team_audit_log', 'read'))
    return { notFound: true as const };
  const baseProps = {
    ...(locale
      ? await serverSideTranslations(locale, ['common', 'documentation'])
      : {}),
    teamFeatures: env.teamFeatures,
    auditTeamId: member.teamId,
  };

  try {
    const auditLogToken = await getViewerToken(member.teamId, session.user.id);

    if (!auditLogToken || !env.retraced.url)
      throw new Error('audit-history-unavailable');

    return {
      props: {
        ...baseProps,
        error: null,
        auditLogToken,
        retracedHost: env.retraced.url,
      },
    };
  } catch {
    return {
      props: {
        ...baseProps,
        error: {
          message: 'audit-history-unavailable',
        },
        auditLogToken: null,
        retracedHost: null,
      },
    };
  }
}

export default Events;
