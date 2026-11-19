import { createApiKey, fetchApiKeys } from 'models/apiKey';
import type { NextApiRequest, NextApiResponse } from 'next';
import { recordMetric } from '@/lib/metrics';
import { ApiError } from '@/lib/errors';
import { serializeForApi } from '@/lib/serialize';
import {
  authorizeApiKeyManagement,
  sendApiKeyError,
} from '@/lib/api-keys/server';
import { getApiKeyAccess, requireApiKeyCreation } from '@/lib/api-keys/access';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie, Authorization');

  try {
    switch (method) {
      case 'GET':
        await handleGET(req, res);
        break;
      case 'POST':
        await handlePOST(req, res);
        break;
      default:
        res.setHeader('Allow', 'GET, POST');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch (error) {
    sendApiKeyError(error, res);
  }
}

// Get API keys
const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await authorizeApiKeyManagement(req, res, 'read');

  const apiKeys = await fetchApiKeys(teamMember.teamId);

  recordMetric('apikey.fetched');

  res.json({
    data: serializeForApi(apiKeys),
    access: await getApiKeyAccess(teamMember),
  });
};

// Create an API key
const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await authorizeApiKeyManagement(req, res, 'create');
  let body: unknown = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      throw new ApiError(400, 'Invalid request body');
    }
  }
  const name =
    body && typeof body === 'object' && !Array.isArray(body) && 'name' in body
      ? body.name
      : undefined;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100)
    throw new ApiError(400, 'Invalid API key name');

  await requireApiKeyCreation(teamMember);

  const apiKey = await createApiKey({
    name: name.trim(),
    teamId: teamMember.teamId,
  });

  recordMetric('apikey.created');

  res.status(201).json({ data: { apiKey } });
};
