import type { NextApiRequest, NextApiResponse } from 'next';
import rateLimit from '@/lib/rate-limit';
import { clientIp } from './request';

/** Headers every token-bearing response must carry (spec 7.5, acceptance 18). */
export const setTokenPageHeaders = (res: {
  setHeader: (name: string, value: string) => unknown;
}) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
};

const byIp = rateLimit({ interval: 60_000, uniqueTokenPerInterval: 2000 });
const byEmail = rateLimit({
  interval: 3_600_000,
  uniqueTokenPerInterval: 2000,
});

/** Returns true when the request may proceed; sends 429 otherwise. */
export const enforceRateLimit = async (
  req: NextApiRequest,
  res: NextApiResponse,
  opts: { email?: string; perMinute?: number; perHour?: number } = {}
) => {
  try {
    await byIp.check(
      opts.perMinute ?? 20,
      `ip:${clientIp(req) ?? 'unknown'}`,
      res
    );
    if (opts.email) {
      await byEmail.check(
        opts.perHour ?? 10,
        `email:${opts.email.toLowerCase()}`
      );
    }
    return true;
  } catch {
    res
      .status(429)
      .json({ data: null, error: { message: 'Too many requests' } });
    return false;
  }
};
