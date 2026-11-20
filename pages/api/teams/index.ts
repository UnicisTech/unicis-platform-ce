import { slugify } from '@/lib/common';
import { ApiError } from '@/lib/errors';
import { getSession } from '@/lib/session';
import { createTeam, getTeams, isTeamExists } from 'models/team';
import type { NextApiRequest, NextApiResponse } from 'next';
import { recordMetric } from '@/lib/metrics';
import { serializeForApi } from '@/lib/serialize';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { getTeamEntitlementView } from '@/lib/licensing/view';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;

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
  } catch (error: any) {
    const message = error.message || 'Something went wrong';
    const status = error.status || 500;

    res.status(status).json({ error: { message } });
  }
}

// Get teams
const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  const session = await getSession(req, res);
  if (!session?.user?.id) {
    throw new ApiError(401, 'Unauthorized');
  }

  const teams = await getTeams(session?.user.id as string);

  recordMetric('team.fetched');

  const items = await Promise.all(
    teams.map(async (team) => ({
      ...team,
      entitlement: await getTeamEntitlementView(team.id),
    }))
  );
  res.status(200).json({ data: serializeForApi(items) });
};

// Create a team
const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const { name } = req.body;

  const session = await getSession(req, res);
  if (!session?.user?.id || !session?.user?.email) {
    throw new ApiError(401, 'Unauthorized');
  }
  const slug = slugify(name);

  if (await isTeamExists([{ slug }])) {
    throw new ApiError(400, 'A team with the name already exists.');
  }

  const team = await createTeam({
    userEmail: session?.user?.email as string,
    userId: session?.user?.id as string,
    name,
    slug,
  });

  recordMetric('team.created');
  trackServerEvent(MatomoEvent.OrgCreated);

  res.status(200).json({ data: serializeForApi(team) });
};
