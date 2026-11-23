import { hasRequiredPlan, planOrder } from '@/lib/subscriptions';
import type { SubscriptionType } from '@/lib/subscriptions';
import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { isAllowed } from '@/lib/permissions';
import { logError } from '@/lib/logger';

/** Legacy response contract, now using verified local license state only. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const session = await getSession(req, res);
    const userId = session?.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const { teamId, plan } = req.body ?? {};
    if (
      typeof teamId !== 'string' ||
      !teamId ||
      teamId.length > 256 ||
      typeof plan !== 'string' ||
      !Object.hasOwn(planOrder, plan)
    )
      return res.status(400).json({ error: 'Invalid team or plan.' });
    const member = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId } },
      select: { id: true, role: true },
    });
    if (!member || !isAllowed(member.role, 'team', 'read'))
      return res.status(403).json({ error: 'Insufficient permissions.' });
    const entitlement = await getTeamEntitlement(teamId);
    return res.status(200).json({
      hasPlan: hasRequiredPlan(entitlement.tier, plan as SubscriptionType),
      currentPlan: entitlement.tier,
    });
  } catch {
    logError('Failed to resolve team plan');
    return res.status(500).json({ error: 'Internal Server Error.' });
  }
}
