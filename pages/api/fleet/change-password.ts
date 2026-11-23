import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { logError } from '@/lib/logger';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  const fleetBase = process.env.FLEET_API_URL;
  const fleetServiceToken = process.env.FLEET_SERVICE_TOKEN;

  if (!fleetBase || !fleetServiceToken) {
    return res.status(503).json({ error: 'FLEET_NOT_CONFIGURED' });
  }

  const session = await getSession(req, res);
  const userId = session?.user?.id;

  if (!userId) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }

  const { oldPassword, newPassword } = req.body as {
    oldPassword?: string;
    newPassword?: string;
  };

  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'INVALID_PAYLOAD' });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  if (!user?.email) {
    return res.status(404).json({ error: 'USER_NOT_FOUND' });
  }

  try {
    const changeRes = await fetch(
      `${fleetBase}/api/v1/account/change-password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fleetServiceToken}`,
        },
        body: JSON.stringify({
          email: user.email,
          oldPassword,
          newPassword,
        }),
      }
    );

    if (!changeRes.ok) {
      const text = await changeRes.text();
      logError('Fleet change password failed:', text);
      return res
        .status(changeRes.status)
        .json({ error: 'CHANGE_PASSWORD_FAILED' });
    }

    const data = await changeRes.json();
    return res.status(200).json(data);
  } catch (err) {
    logError('Fleet change password error:', err);
    return res.status(500).json({ error: 'FAILED_TO_CHANGE_PASSWORD' });
  }
}
