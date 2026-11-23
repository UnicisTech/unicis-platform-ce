import type { NextApiRequest, NextApiResponse } from 'next';
import crypto from 'crypto';

import env from '@/lib/env';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { ApiError } from '@/lib/errors';
import { handleEvents } from '@/lib/jackson/dsyncEvents';
import { logError } from '@/lib/logger';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    if (req.method != 'POST') {
      throw new ApiError(400, `Method ${req.method} Not Allowed`);
    }

    if (!verifyWebhookSignature(req)) {
      logError('Signature verification failed.');
      res.end();
      return;
    }

    await handleEvents(req.body);

    res.end();
  } catch (error) {
    if (error instanceof TeamQuotaError)
      return res.status(error.status).json({
        error: {
          message: error.message,
          code: error.code,
          quota: error.quota,
          limit: error.limit,
        },
      });
    if (error instanceof ApiError)
      return res
        .status(error.status)
        .json({ error: { message: error.message } });
    logError('[DirectorySync] event-failed');
    return res
      .status(500)
      .json({ error: { message: 'Directory provisioning failed.' } });
  }
}

const verifyWebhookSignature = (req: NextApiRequest) => {
  const signatureHeader = req.headers['boxyhq-signature'] as string;

  if (!signatureHeader) {
    return false;
  }

  const [t, s] = signatureHeader.split(',');
  const timestamp = parseInt(t.split('=')[1]);
  const signature = s.split('=')[1];

  const expectedSignature = crypto
    .createHmac('sha256', env.jackson.dsync.webhook_secret as string)
    .update(`${timestamp}.${JSON.stringify(req.body)}`)
    .digest('hex');

  return signature === expectedSignature;
};
