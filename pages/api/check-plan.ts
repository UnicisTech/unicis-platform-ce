import { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { hasRequiredPlan } from '@/lib/subscriptions';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { FEATURE_TIER } from '@/lib/licensing/features';
import { isAllowed } from '@/lib/permissions';
import { getSession } from '@/lib/session';
import { logError } from '@/lib/logger';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res
      .status(405)
      .json({ error: 'Method Not Allowed', hasPlan: false });
  }

  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized', hasPlan: false });
  }

  const { slug } = req.body ?? {};

  if (typeof slug !== 'string' || !slug || slug.length > 256) {
    return res.status(400).json({ error: 'Missing team slug', hasPlan: false });
  }

  try {
    const team = await prisma.team.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!team) {
      return res.status(404).json({ error: 'Team not found', hasPlan: false });
    }

    const membership = await prisma.teamMember.findUnique({
      where: {
        teamId_userId: {
          teamId: team.id,
          userId,
        },
      },
      select: { id: true, role: true },
    });

    if (!membership || !isAllowed(membership.role, 'asset_dashboard', 'read')) {
      return res
        .status(403)
        .json({ error: 'Insufficient permissions', hasPlan: false });
    }

    const entitlement = await getTeamEntitlement(team.id);
    if (!hasRequiredPlan(entitlement.tier, FEATURE_TIER.assetManagement)) {
      return res
        .status(403)
        .json({ error: 'Insufficient plan', hasPlan: false });
    }

    return res.status(200).json({ hasPlan: true });
  } catch (error) {
    logError('Error checking plan:', error);
    return res
      .status(500)
      .json({ error: 'Internal Server Error', hasPlan: false });
  }
}
