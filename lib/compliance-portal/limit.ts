import type { NextApiRequest } from 'next';
import type { IncomingMessage } from 'http';
import rateLimit from '@/lib/rate-limit';

const limiter = rateLimit({ interval: 60_000, uniqueTokenPerInterval: 2000 });
export const PUBLIC_REQUESTS_PER_MINUTE = 120;

type Req = NextApiRequest | IncomingMessage;

const ipOf = (req: Req) => {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
    ?.split(',')[0]
    ?.trim();
  return first || req.socket?.remoteAddress || 'unknown';
};

/** Per-IP token bucket on the public routes. Resolves true when allowed. */
export const allowPublicRequest = async (req: Req) => {
  try {
    await limiter.check(PUBLIC_REQUESTS_PER_MINUTE, `portal:${ipOf(req)}`);
    return true;
  } catch {
    return false;
  }
};
