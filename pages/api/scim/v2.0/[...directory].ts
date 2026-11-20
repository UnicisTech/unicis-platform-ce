import type { NextApiRequest, NextApiResponse } from 'next';
import type { DirectorySyncRequest } from '@boxyhq/saml-jackson';

import env from '@/lib/env';
import jackson from '@/lib/jackson';
import { extractAuthToken } from '@/lib/server-common';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { ApiError } from '@/lib/errors';
import { handleEvents } from '@/lib/jackson/dsyncEvents';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!env.teamFeatures.dsync) {
    return res.status(404).json({ error: { message: 'Not Found' } });
  }

  const { directorySync } = await jackson();

  const { method, query, body } = req;

  const directory = query.directory as string[];
  const [directoryId, path, resourceId] = directory;
  let payload = body;
  if (typeof body === 'string') {
    try {
      payload = JSON.parse(body);
    } catch {
      return res.status(400).json({
        schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
        status: '400',
        detail: 'Invalid SCIM request.',
      });
    }
  }

  // Handle the SCIM API requests
  const request: DirectorySyncRequest = {
    method: method as string,
    body: payload || undefined,
    directoryId,
    resourceId,
    resourceType: path === 'Users' ? 'users' : 'groups',
    apiSecret: extractAuthToken(req),
    query: {
      count: req.query.count ? parseInt(req.query.count as string) : undefined,
      startIndex: req.query.startIndex
        ? parseInt(req.query.startIndex as string)
        : undefined,
      filter: req.query.filter as string,
    },
  };

  try {
    const { status, data } = await directorySync.requests.handle(
      request,
      handleEvents
    );
    return res.status(status).json(data);
  } catch (error) {
    const status =
      error instanceof TeamQuotaError || error instanceof ApiError
        ? error.status
        : 500;
    return res.status(status).json({
      schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
      status: String(status),
      detail:
        error instanceof ApiError
          ? error.message
          : 'Directory provisioning failed.',
    });
  }
}
