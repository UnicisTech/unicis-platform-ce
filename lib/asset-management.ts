// Pages Router server helper: used only by getServerSideProps and API routes.
// The App Router's server-only marker is not supported by Pages page imports.
import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import env from '@/lib/env';
import { isAllowed } from '@/lib/permissions';

export {
  AssetAccessError,
  sendAssetAccessError,
  requireAssetPermission,
  requireAssetAccess,
  getAssetAccess,
} from '@/lib/fleet/access';

/** Membership/RBAC first; reading a page does not require a paid license. */
export const assetPageProps =
  (settings: boolean) => async (context: GetServerSidePropsContext) => {
    const session = await getSession(context.req, context.res);
    const userId = session?.user?.id;
    const slug = context.query.slug;
    if (!userId || typeof slug !== 'string' || !slug)
      return { notFound: true as const };
    const member = await prisma.teamMember.findFirst({
      where: { userId, team: { slug } },
      include: {
        team: { include: { subscription: true } },
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            lastName: true,
            image: true,
          },
        },
      },
    });
    if (
      !member ||
      !isAllowed(
        member.role,
        settings ? 'asset_settings' : 'asset_dashboard',
        'read'
      )
    )
      return { notFound: true as const };
    return {
      props: {
        ...(context.locale
          ? await serverSideTranslations(context.locale, ['common', 'fleet'])
          : {}),
        team: JSON.parse(JSON.stringify(member.team)),
        teamFeatures: env.teamFeatures,
        slug,
        user: { ...member.user, role: member.role },
        enrollmentToken:
          typeof context.query.fleetEnrollToken === 'string'
            ? context.query.fleetEnrollToken
            : null,
        isTeamAdmin: member.role === 'ADMIN' || member.role === 'OWNER',
      },
    };
  };
