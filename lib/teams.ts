import {
  GetServerSidePropsContext,
  NextApiRequest,
  NextApiResponse,
} from 'next';
import { getSession } from './session';
import { getTeamMember } from 'models/team';
import { parseTeamProperties } from '@/lib/properties';
import env from '@/lib/env';
import { getTeamEntitlementView } from '@/lib/licensing/view';
import { isAllowed } from '@/lib/permissions';

export async function getTeamAccess(
  req: NextApiRequest | GetServerSidePropsContext['req'],
  res: NextApiResponse | GetServerSidePropsContext['res'],
  query: any
) {
  res.setHeader('Cache-Control', 'private, no-store');
  const session = await getSession(req, res);
  const userId = session?.user?.id;
  const slug = query?.slug;

  if (
    !userId ||
    typeof slug !== 'string' ||
    !slug ||
    slug.length > 256 ||
    !session
  ) {
    return null;
  }

  let teamMember;
  try {
    teamMember = await getTeamMember(userId, slug);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2025'
    )
      return null;
    throw error;
  }
  if (!teamMember || !isAllowed(teamMember.role, 'team', 'read')) return null;
  const team = teamMember.team;
  if (teamMember.teamId !== team.id) return null;
  const entitlement = await getTeamEntitlementView(team.id);
  const plan = entitlement.tier;
  // Navigation describes available integrations/history, not paid permission.
  const teamFeatures = { ...env.teamFeatures };

  return {
    session,
    teamMember,
    team,
    plan,
    entitlement,
    teamFeatures,
    teamProperties: parseTeamProperties(team.properties).properties,
  };
}
