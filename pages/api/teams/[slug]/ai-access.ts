import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { getAiAccess, getAiMembership } from '@/lib/ai/access';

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
  try {
    const session = await getSession(req, res);
    if (!session?.user?.id)
      return res.status(401).json({ error: { message: 'Unauthorized' } });
    const slug = req.query.slug;
    if (typeof slug !== 'string' || !slug || slug.length > 256)
      return res.status(400).json({ error: { message: 'Invalid team slug' } });
    const member = await getAiMembership(session.user.id, slug);
    if (!member)
      return res
        .status(403)
        .json({ error: { message: 'Insufficient team permissions' } });
    return res.status(200).json({
      data: await getAiAccess(member.teamId, member.role),
      error: null,
    });
  } catch {
    return res
      .status(503)
      .json({ error: { message: 'AI access status unavailable' } });
  }
}
