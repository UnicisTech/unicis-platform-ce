import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getAssetAccess } from '@/lib/asset-management';
import { isAllowed } from '@/lib/permissions';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }
  const session = await getSession(req, res);
  if (!session?.user?.id)
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  const slug = req.query.slug;
  if (typeof slug !== 'string' || !slug || slug.length > 256)
    return res.status(400).json({ error: { message: 'Invalid team slug' } });
  try {
    const member = await prisma.teamMember.findFirst({
      where: { userId: session.user.id, team: { slug } },
      select: { teamId: true, role: true },
    });
    if (!member || !isAllowed(member.role, 'asset_dashboard', 'read'))
      return res
        .status(403)
        .json({ error: { message: 'Insufficient team permissions' } });
    return res.status(200).json({
      data: await getAssetAccess(member.teamId, member.role),
      error: null,
    });
  } catch {
    return res
      .status(503)
      .json({ error: { message: 'Asset access status unavailable' } });
  }
}
