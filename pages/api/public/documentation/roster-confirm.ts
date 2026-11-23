import type { NextApiRequest, NextApiResponse } from 'next';
import { clientIp } from '@/lib/documentation/request';
import {
  enforceRateLimit,
  setTokenPageHeaders,
} from '@/lib/documentation/public-api';
import { rosterConfirmSchema } from '@/lib/validation/documentation';
import { confirmRosterAcknowledgement } from 'models/documentation-share';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  setTokenPageHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({
      data: null,
      error: { message: `Method ${req.method} Not Allowed` },
    });
  }
  const parsed = rosterConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ data: null, error: { message: 'Invalid request' } });
  }
  if (!(await enforceRateLimit(req, res))) return;
  const result = await confirmRosterAcknowledgement({
    token: parsed.data.token,
    locale: parsed.data.locale,
    ip: clientIp(req),
    userAgent: req.headers['user-agent'] ?? null,
  });
  return res
    .status(result.state === 'confirmed' ? 200 : 404)
    .json({ data: result, error: null });
}
