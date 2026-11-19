import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { requireAssetAccess, sendAssetAccessError } from '@/lib/fleet/access';
import {
  expireFleetAccessTokenCookies,
  getFleetAccessTokenFromCookieStore,
} from '@/lib/fleet/cookies';

const getFleetErrorMessage = (error: any) =>
  error?.error?.message ||
  error?.message ||
  error?.msg ||
  'Fleet team request failed';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  res.setHeader('Cache-Control', 'no-store');

  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  }

  const teamId =
    typeof req.query.teamId === 'string'
      ? req.query.teamId
      : typeof req.body?.teamId === 'string'
        ? req.body.teamId
        : undefined;

  if (!teamId) {
    return res.status(400).json({ error: { message: 'teamId is required' } });
  }

  const membership = await prisma.teamMember.findFirst({
    where: { teamId, userId },
    select: {
      role: true,
      team: { select: { id: true, name: true } },
    },
  });

  if (!membership) {
    return res.status(403).json({ error: { message: 'Forbidden' } });
  }

  if (
    req.method === 'POST' &&
    membership.role !== 'OWNER' &&
    membership.role !== 'ADMIN'
  ) {
    return res
      .status(403)
      .json({ error: { message: 'Insufficient permissions' } });
  }

  try {
    if (req.method === 'POST') {
      await requireAssetAccess(
        userId,
        teamId,
        'team_fleet_connect',
        'create',
        'write'
      );
    }

    const fleetBase = process.env.FLEET_API_URL?.replace(/\/+$/, '');
    const fleetToken = getFleetAccessTokenFromCookieStore(req.cookies);

    if (!fleetBase) {
      return res
        .status(503)
        .json({ error: { message: 'FLEET_NOT_CONFIGURED' } });
    }

    if (!fleetToken) {
      return res
        .status(401)
        .json({ error: { message: 'Fleet not authenticated' } });
    }

    const response = await fetch(
      req.method === 'GET'
        ? `${fleetBase}/api/v1/team/${encodeURIComponent(teamId)}`
        : `${fleetBase}/api/v1/team/create`,
      {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          'Unicis-Fleet-API-Authorization': `UnicisBearer ${fleetToken}`,
        },
        body:
          req.method === 'POST'
            ? JSON.stringify({
                id: membership.team.id,
                name: membership.team.name,
              })
            : undefined,
        redirect: 'manual',
      }
    );
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 401) expireFleetAccessTokenCookies(res);
      return res.status(response.status).json({
        error: { message: getFleetErrorMessage(data) },
      });
    }

    return res.status(response.status).json(data);
  } catch (error) {
    if (sendAssetAccessError(error, res)) return;
    console.error('[FleetTeam] Request failed:', error);
    return res
      .status(502)
      .json({ error: { message: 'Fleet service is unavailable' } });
  }
}
