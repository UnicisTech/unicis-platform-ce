import { deleteApiKey } from 'models/apiKey';
import type { NextApiRequest, NextApiResponse } from 'next';
import { recordMetric } from '@/lib/metrics';
import { ApiError } from '@/lib/errors';
import {
  authorizeApiKeyManagement,
  sendApiKeyError,
} from '@/lib/api-keys/server';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie, Authorization');

  try {
    switch (method) {
      case 'DELETE':
        await handleDELETE(req, res);
        break;
      default:
        res.setHeader('Allow', 'DELETE');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch (error) {
    sendApiKeyError(error, res);
  }
}

// Delete an API key
const handleDELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await authorizeApiKeyManagement(req, res, 'delete');

  const { apiKeyId } = req.query;
  if (typeof apiKeyId !== 'string' || !apiKeyId || apiKeyId.length > 256)
    throw new ApiError(400, 'Invalid API key identifier');

  const removed = await deleteApiKey(apiKeyId, teamMember.teamId);
  if (removed.count === 0) throw new ApiError(404, 'API key not found');

  recordMetric('apikey.removed');

  res.json({ data: {} });
};
