import {
  isAllowed,
  permissions,
  type Action,
  type Permission,
} from '@/lib/permissions';
import { canReadPolicyHub } from '@/lib/documentation/license';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { hasFeatureTier } from '@/lib/licensing/features';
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

  res.setHeader('Cache-Control', 'private, no-store');
  const { tier } = await getTeamEntitlement(teamRole.teamId);
  const planHasPolicyHub = hasFeatureTier(tier, 'policyHub');
  const planHasIncidents = hasFeatureTier(tier, 'incidentManagement');
  const canReadPolicies = await canReadPolicyHub(teamRole, planHasPolicyHub);
  const readActions: Action[] = ['read', 'view_acknowledgements'];
  const granted = permissions[teamRole.role].flatMap<Permission>(
    (permission) => {
      if (permission.resource === 'incident' && !planHasIncidents) return [];
      if (permission.resource !== 'documentation' || planHasPolicyHub)
        return [permission];
      if (!canReadPolicies) return [];
      return [
        {
          resource: 'documentation',
          actions: readActions.filter((action) =>
            isAllowed(teamRole.role, 'documentation', action)
          ),
        },
      ];
    }
  );

  res.json({ data: granted });
};
