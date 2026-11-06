import { permissions } from '@/lib/permissions';
import { hasIncidentManagement, hasPolicyHub } from '@/lib/subscriptions';
import { throwIfNoTeamAccess } from 'models/team';
import type { NextApiRequest, NextApiResponse } from 'next';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    switch (req.method) {
      case 'GET':
        await handleGET(req, res);
        break;
      default:
        res.setHeader('Allow', 'GET');
        res.status(405).json({
          error: { message: `Method ${req.method} Not Allowed` },
        });
    }
  } catch (error: any) {
    const message = error.message || 'Something went wrong';
    const status = error.status || 500;

    res.status(status).json({ error: { message } });
  }
}

// Get permissions for a team for the current user
const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamRole = await throwIfNoTeamAccess(req, res);

  // Policy Lifecycle Management is not part of the Community plan
  const planHasPolicyHub = hasPolicyHub(teamRole.team.subscription);
  // Incident Management requires the Premium or Ultimate plan
  const planHasIncidents = hasIncidentManagement(teamRole.team.subscription);
  const granted = permissions[teamRole.role].filter(
    (permission) =>
      (planHasPolicyHub || permission.resource !== 'documentation') &&
      (planHasIncidents || permission.resource !== 'incident')
  );

  res.json({ data: granted });
};
