import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import type { RoleType } from '@/lib/permissions';
import { getFleetAccessTokenFromCookieStore } from '@/lib/fleet/cookies';
import { expireFleetAccessTokenCookies } from '@/lib/fleet/cookies';
import { isFleetMockEnabled } from '@/lib/fleet/mock/config';
import { handleFleetMockRequest } from '@/lib/fleet/mock/handler';
import {
  resolveFleetProxyPolicy,
  roleCanAccessFleetRoute,
} from '@/lib/fleet/proxyPolicy';
import { requestFleetServer, sendFleetResponse } from '@/lib/fleet/server';

const getRequestPath = (req: NextApiRequest) => {
  const path = req.query.path;

  if (Array.isArray(path)) return path;
  return typeof path === 'string' ? [path] : [];
};

const getMockEndpoint = (endpoint: string, query: NextApiRequest['query']) => {
  const searchParams = new URLSearchParams();

  Object.entries(query).forEach(([key, value]) => {
    if (key === 'path' || value === undefined) return;

    const values = Array.isArray(value) ? value : [value];
    values.forEach((entry) => searchParams.append(key, entry));
  });

  const queryString = searchParams.toString();
  return `${endpoint}${queryString ? `?${queryString}` : ''}`;
};

const getMockRequestOptions = (req: NextApiRequest): RequestInit => ({
  method: req.method,
  body:
    req.method === 'GET' || req.method === 'HEAD'
      ? undefined
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    const session = await getSession(req, res);
    const userId = session?.user?.id;

    if (!userId) {
      return res.status(401).json({ error: { message: 'Unauthorized' } });
    }

    const policy = resolveFleetProxyPolicy(getRequestPath(req), req.method);

    if (!policy) {
      return res.status(404).json({
        error: { message: 'Fleet endpoint is not available through the proxy' },
      });
    }

    const membership = await prisma.teamMember.findUnique({
      where: {
        teamId_userId: {
          teamId: policy.teamId,
          userId,
        },
      },
      select: { role: true },
    });

    if (!membership) {
      return res.status(403).json({ error: { message: 'Forbidden' } });
    }

    if (!roleCanAccessFleetRoute(membership.role as RoleType, policy)) {
      return res.status(403).json({
        error: { message: 'Insufficient permissions' },
      });
    }

    if (isFleetMockEnabled()) {
      const response = await handleFleetMockRequest(
        policy.version,
        getMockEndpoint(policy.endpoint, req.query),
        getMockRequestOptions(req)
      );

      await sendFleetResponse(response, res);
      return;
    }

    const token = getFleetAccessTokenFromCookieStore(req.cookies);

    if (!token) {
      return res.status(401).json({
        error: { message: 'Fleet not authenticated' },
      });
    }

    const response = await requestFleetServer({
      body: req.body,
      endpoint: policy.endpoint,
      method: req.method || 'GET',
      query: req.query,
      token,
      version: policy.version,
    });

    if (response.status === 401) expireFleetAccessTokenCookies(res);
    await sendFleetResponse(response, res);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }

    const configuredStatus = (error as Error & { status?: number }).status;
    const status = configuredStatus ?? 502;
    const message =
      configuredStatus === 503
        ? 'FLEET_NOT_CONFIGURED'
        : 'Fleet service is unavailable';

    console.error('[FleetProxy] Request failed:', error);
    return res.status(status).json({ error: { message } });
  }
}
