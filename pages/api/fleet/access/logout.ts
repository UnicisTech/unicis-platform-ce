import type { NextApiRequest, NextApiResponse } from 'next';
import { expireFleetAccessTokenCookies } from '@/lib/fleet/cookies';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  res.setHeader('Cache-Control', 'no-store');
  expireFleetAccessTokenCookies(res);
  return res.status(204).end();
}
