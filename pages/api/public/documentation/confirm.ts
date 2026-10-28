import type { NextApiRequest, NextApiResponse } from 'next';
import { clientIp } from '@/lib/documentation/request';
import {
  enforceRateLimit,
  setTokenPageHeaders,
} from '@/lib/documentation/public-api';
import { confirmAcknowledgementSchema } from '@/lib/validation/documentation';
import { confirmAcknowledgement } from 'models/documentation-share';

// POST only: a GET on the emailed link never confirms (scanner-safe).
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
  const parsed = confirmAcknowledgementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ data: null, error: { message: 'Invalid request' } });
  }
  if (!(await enforceRateLimit(req, res))) return;
  const result = await confirmAcknowledgement({
    confirmToken: parsed.data.confirmToken,
    ip: clientIp(req),
    userAgent: req.headers['user-agent'] ?? null,
  });
  const status =
    result.state === 'confirmed' ? 200 : result.state === 'expired' ? 410 : 404;
  return res.status(status).json({ data: result, error: null });
}
