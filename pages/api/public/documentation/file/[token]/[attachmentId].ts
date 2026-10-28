import type { NextApiRequest, NextApiResponse } from 'next';
import {
  enforceRateLimit,
  setTokenPageHeaders,
} from '@/lib/documentation/public-api';
import { getPublicAttachment } from 'models/documentation-share';

// File of an attachment-based document; the token travels in the path.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  setTokenPageHeaders(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({
      data: null,
      error: { message: `Method ${req.method} Not Allowed` },
    });
  }
  if (!(await enforceRateLimit(req, res, { perMinute: 60 }))) return;
  const attachment = await getPublicAttachment(
    String(req.query.token),
    String(req.query.attachmentId)
  );
  if (!attachment)
    return res
      .status(404)
      .json({ data: null, error: { message: 'Not found' } });
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`
  );
  return res.status(200).send(Buffer.from(attachment.fileData));
}
