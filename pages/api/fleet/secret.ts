import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import {
  requireAssetAccess,
  requireAssetPermission,
  sendAssetAccessError,
} from '@/lib/fleet/access';
import {
  expireFleetAccessTokenCookies,
  getFleetAccessTokenFromCookieStore,
} from '@/lib/fleet/cookies';
import { fleetPathSegment } from '@/lib/fleet/path-segment';
import { logError } from '@/lib/logger';

const getFleetErrorMessage = (error: any, fallback: string) =>
  error?.error?.message || error?.message || error?.msg || fallback;

const isMissingSecretError = (status: number, message: string) =>
  status === 404 ||
  /secret.*not found|not found.*secret|no.*secret/i.test(message);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'private, no-store');
  const { method } = req;

  try {
    switch (method) {
      case 'GET':
        await handleGET(req, res);
        break;
      case 'POST':
        await handlePOST(req, res);
        break;
      case 'DELETE':
        await handleDELETE(req, res);
        break;
      default:
        res.setHeader('Allow', 'GET, POST, DELETE');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch (error: any) {
    if (sendAssetAccessError(error, res)) return;
    const message = error.message || 'Something went wrong';
    const status = error.status || 500;

    res.status(status).json({ error: { message } });
  }
}

const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  }

  const teamId =
    typeof req.query.teamId === 'string' ? req.query.teamId : undefined;

  if (!teamId) {
    return res
      .status(400)
      .json({ error: { message: 'teamId query param is required' } });
  }

  try {
    fleetPathSegment(teamId);
  } catch {
    return res
      .status(400)
      .json({ error: { message: 'teamId query param is invalid' } });
  }
  await requireAssetAccess(userId, teamId, 'team_fleet_connect', 'create');

  const fleetBase = process.env.FLEET_API_URL;
  const fleetToken = getFleetAccessTokenFromCookieStore(req.cookies);

  if (!fleetBase) {
    return res.status(503).json({
      error: { message: 'FLEET_NOT_CONFIGURED' },
    });
  }

  if (!fleetToken) {
    return res.status(401).json({
      error: { message: 'Fleet not authenticated' },
    });
  }

  // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
  // bearer:disable javascript_lang_http_url_using_user_input
  const response = await fetch(
    `${fleetBase}/api/v1/fleet/teams/${fleetPathSegment(teamId)}/secret`,
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401) expireFleetAccessTokenCookies(res);
    const message = getFleetErrorMessage(error, 'Failed to fetch Fleet secret');

    return res.status(response.status).json({
      error: {
        message,
      },
    });
  }

  const data = await response.json();
  return res.status(200).json(data);
};

const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  }

  const teamId =
    typeof req.body?.teamId === 'string' ? req.body.teamId : undefined;
  const action = req.body?.action;

  if (!teamId) {
    return res.status(400).json({ error: { message: 'teamId is required' } });
  }

  if (action !== 'order' && action !== 'renew') {
    return res.status(400).json({ error: { message: 'Unsupported action' } });
  }

  await requireAssetAccess(
    userId,
    teamId,
    'team_fleet_connect',
    action === 'renew' ? 'update' : 'create',
    'write'
  );

  const fleetBase = process.env.FLEET_API_URL;
  const fleetToken = getFleetAccessTokenFromCookieStore(req.cookies);

  if (!fleetBase) {
    return res.status(503).json({ error: { message: 'FLEET_NOT_CONFIGURED' } });
  }

  if (!fleetToken) {
    return res
      .status(401)
      .json({ error: { message: 'Fleet not authenticated' } });
  }

  const suffix = action === 'renew' ? '/renew' : '';
  const response = await fetch(
    `${fleetBase}/api/v1/fleet/teams/${encodeURIComponent(teamId)}/secret${suffix}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
      },
    }
  );
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) expireFleetAccessTokenCookies(res);
    return res.status(response.status).json({
      error: {
        message: getFleetErrorMessage(data, 'Fleet secret request failed'),
      },
    });
  }

  return res.status(response.status).json(data);
};

const handleDELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  }

  const teamId =
    typeof req.query.teamId === 'string' ? req.query.teamId : undefined;

  if (!teamId) {
    return res
      .status(400)
      .json({ error: { message: 'teamId query param is required' } });
  }

  // Explicit credential revocation remains available after license loss.
  await requireAssetPermission(userId, teamId, 'team_fleet_connect', 'delete');

  const fleetBase = process.env.FLEET_API_URL;
  const fleetToken = getFleetAccessTokenFromCookieStore(req.cookies);

  if (!fleetBase) {
    return res.status(503).json({
      error: { message: 'FLEET_NOT_CONFIGURED' },
    });
  }

  if (!fleetToken) {
    return res.status(401).json({
      error: { message: 'Fleet not authenticated' },
    });
  }

  const fleetSecretUrl = `${fleetBase}/api/v1/fleet/teams/${fleetPathSegment(teamId)}/secret`;
  const fleetHeaders = {
    'Content-Type': 'application/json',
    'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
  };

  // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
  // bearer:disable javascript_lang_http_url_using_user_input
  const response = await fetch(fleetSecretUrl, {
    method: 'DELETE',
    headers: fleetHeaders,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401) expireFleetAccessTokenCookies(res);
    const message = getFleetErrorMessage(
      error,
      'Failed to delete Fleet secret'
    );

    if (isMissingSecretError(response.status, message)) {
      return res.status(200).json({ deleted: true, alreadyDeleted: true });
    }

    // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
    // bearer:disable javascript_lang_http_url_using_user_input
    const verifyResponse = await fetch(fleetSecretUrl, {
      method: 'GET',
      headers: fleetHeaders,
    });

    if (!verifyResponse.ok) {
      const verifyError = await verifyResponse.json().catch(() => ({}));
      if (verifyResponse.status === 401) expireFleetAccessTokenCookies(res);
      const verifyMessage = getFleetErrorMessage(
        verifyError,
        'Failed to fetch Fleet secret'
      );

      if (isMissingSecretError(verifyResponse.status, verifyMessage)) {
        return res.status(200).json({ deleted: true, alreadyDeleted: true });
      }
    }

    logError('[Fleet secret delete] Fleet API error:', {
      status: response.status,
      message,
      error,
    });

    return res.status(response.status).json({
      error: {
        message,
      },
    });
  }

  const data = await response.json().catch(() => ({}));
  return res.status(200).json(data);
};
