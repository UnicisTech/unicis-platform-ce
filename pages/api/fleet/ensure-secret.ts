import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import {
  requireAssetAccess,
  sendAssetAccessError,
} from '@/lib/asset-management';
import {
  expireFleetAccessTokenCookies,
  getFleetAccessTokenFromCookieStore,
} from '@/lib/fleet/cookies';
import { fleetPathSegment } from '@/lib/fleet/path-segment';
import { logError, logInfo } from '@/lib/logger';

/**
 * Ensures Fleet secret exists for the current user
 * Creates one if it doesn't exist
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const session = await getSession(req, res);
    const userId = session?.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { teamId } = req.body as { teamId: string };

    if (!teamId) {
      return res.status(400).json({ error: 'teamId is required' });
    }

    await requireAssetAccess(userId, teamId, 'team_fleet_connect', 'create');

    const fleetBase = process.env.FLEET_API_URL;
    const fleetToken = getFleetAccessTokenFromCookieStore(req.cookies);

    if (!fleetBase) {
      return res.status(503).json({ error: 'FLEET_NOT_CONFIGURED' });
    }

    if (!fleetToken) {
      return res.status(401).json({ error: 'Fleet not authenticated' });
    }

    // Check if secret exists
    // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
    // bearer:disable javascript_lang_http_url_using_user_input
    const getRes = await fetch(
      `${fleetBase}/api/v1/fleet/teams/${fleetPathSegment(teamId)}/secret`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
        },
      }
    );

    if (getRes.ok) {
      // Secret already exists
      const secret = await getRes.json();
      return res.status(200).json({ exists: true, secret });
    }

    if (getRes.status === 401) {
      expireFleetAccessTokenCookies(res);
      return res.status(401).json({ error: 'Fleet authentication expired' });
    }

    // 403 - User doesn't have permission (e.g., member role)
    if (getRes.status === 403) {
      logInfo(
        `[EnsureSecret] User ${userId} doesn't have permission to access secret (member role)`
      );
      return res.status(200).json({ exists: false, forbidden: true });
    }

    // Secret doesn't exist (404), create it
    if (getRes.status === 404) {
      // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
      // bearer:disable javascript_lang_http_url_using_user_input
      const createRes = await fetch(
        `${fleetBase}/api/v1/fleet/teams/${fleetPathSegment(teamId)}/secret`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
          },
        }
      );

      if (createRes.ok) {
        const secret = await createRes.json();
        logInfo(
          '[EnsureSecret] Created secret for user',
          String(userId),
          'in team',
          String(teamId)
        );
        return res.status(201).json({ created: true, secret });
      } else {
        if (createRes.status === 401) {
          expireFleetAccessTokenCookies(res);
          return res
            .status(401)
            .json({ error: 'Fleet authentication expired' });
        }
        const errorData = await createRes.json().catch(() => ({}));
        logError(
          '[EnsureSecret] Failed to create secret:',
          createRes.status,
          errorData
        );
        return res
          .status(500)
          .json({ error: 'Failed to create secret', details: errorData });
      }
    }

    // Other error
    const errorText = await getRes.text();
    logError('[EnsureSecret] Unexpected error:', getRes.status, errorText);
    return res.status(500).json({
      error: 'Failed to check secret existence',
      status: getRes.status,
    });
  } catch (err) {
    if (sendAssetAccessError(err, res)) return;
    logError('[EnsureSecret] Unhandled error:', err);
    return res.status(500).json({
      error: 'Internal server error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
