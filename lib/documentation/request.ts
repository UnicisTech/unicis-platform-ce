import type { NextApiRequest } from 'next';

export const clientIp = (req: NextApiRequest) => {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
    ?.split(',')[0]
    ?.trim();
  return first || req.socket?.remoteAddress || null;
};
