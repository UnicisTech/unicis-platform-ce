import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import {
  expireFleetAccessTokenCookies,
  setFleetAccessTokenCookie,
} from '@/lib/fleet/cookies';

const getFleetErrorMessage = (error: any) =>
  error?.error?.message || error?.message || error?.msg || 'Fleet login failed';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: { message: 'Method not allowed' } });
  }

  res.setHeader('Cache-Control', 'no-store');

  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: { message: 'Unauthorized' } });
  }

  const password =
    typeof req.body?.password === 'string' ? req.body.password : undefined;

  if (!password) {
    return res.status(400).json({ error: { message: 'Password is required' } });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  if (!user?.email) {
    return res.status(404).json({ error: { message: 'User not found' } });
  }

  const fleetBase = process.env.FLEET_API_URL?.replace(/\/+$/, '');

  if (!fleetBase) {
    return res.status(503).json({ error: { message: 'FLEET_NOT_CONFIGURED' } });
  }

  try {
    const response = await fetch(`${fleetBase}/api/v1/account/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password }),
      redirect: 'manual',
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      expireFleetAccessTokenCookies(res);
      return res.status(response.status).json({
        error: { message: getFleetErrorMessage(data) },
      });
    }

    const secretKey = data?.fleet_access?.secret_key;

    if (!secretKey) {
      expireFleetAccessTokenCookies(res);
      return res
        .status(502)
        .json({ error: { message: 'No Fleet access token received' } });
    }

    if (data.is_temporary_password) {
      expireFleetAccessTokenCookies(res);
    } else {
      setFleetAccessTokenCookie(
        res,
        secretKey,
        data.fleet_access?.expiration_date
      );
    }

    return res.status(200).json({
      message: data.msg,
      is_temporary_password: Boolean(data.is_temporary_password),
      fleet_access: {
        is_active: Boolean(data.fleet_access?.is_active),
        expiration_date: data.fleet_access?.expiration_date ?? null,
      },
    });
  } catch (error) {
    console.error('[FleetAccess] Login failed:', error);
    return res
      .status(502)
      .json({ error: { message: 'Fleet service is unavailable' } });
  }
}
