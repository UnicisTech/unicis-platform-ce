import { captureModuleError } from '@/lib/error-tracking';
import type { NextApiRequest, NextApiResponse } from 'next';
import { clientIp } from '@/lib/documentation/request';
import {
  enforceRateLimit,
  setTokenPageHeaders,
} from '@/lib/documentation/public-api';
import { requestAcknowledgementSchema } from '@/lib/validation/documentation';
import { DocumentationError } from 'models/documentation-core';
import { requestAcknowledgement } from 'models/documentation-share';
import { logError } from '@/lib/logger';

// Open-link flow, step 3-4. The response never reveals whether the email was used.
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
  const parsed = requestAcknowledgementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ data: null, error: { message: 'Invalid request' } });
  }
  if (!(await enforceRateLimit(req, res, { email: parsed.data.email }))) return;
  try {
    await requestAcknowledgement({
      ...parsed.data,
      ip: clientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    return res.status(202).json({ data: { accepted: true }, error: null });
  } catch (error) {
    if (
      error instanceof DocumentationError &&
      error.code === 'SHARING_DISABLED_NO_EMAIL'
    ) {
      return res
        .status(503)
        .json({ data: null, error: { message: 'Sharing unavailable' } });
    }
    logError('Unexpected error', error);
    captureModuleError('policy-hub', error);
    return res.status(202).json({ data: { accepted: true }, error: null });
  }
}
