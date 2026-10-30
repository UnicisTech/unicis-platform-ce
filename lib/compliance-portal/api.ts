import type { NextApiRequest, NextApiResponse } from 'next';
import { throwIfNoTeamAccess } from 'models/team';
import { ApiError } from '@/lib/errors';
import { isAllowed } from 'models/user';
import type { Action } from '@/lib/permissions';
import { ok, sendDocError, body } from '@/lib/documentation/api';
import type { PortalActor } from 'models/compliance-portal';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type PortalHandler = (
  req: NextApiRequest,
  res: NextApiResponse,
  ctx: { teamId: string; teamSlug: string; actor: PortalActor }
) => Promise<unknown>;

/** Team-scoped admin route: 405 with Allow, session + team access, RBAC per method. */
export const portalRoute =
  (
    handlers: Partial<Record<Method, PortalHandler>>,
    permissions: Partial<Record<Method, Action>> = {}
  ) =>
  async (req: NextApiRequest, res: NextApiResponse) => {
    const method = req.method as Method;
    const handler = handlers[method];
    if (!handler) {
      res.setHeader('Allow', Object.keys(handlers));
      return res.status(405).json({
        data: null,
        error: { message: `Method ${req.method} Not Allowed` },
      });
    }
    try {
      const member = await throwIfNoTeamAccess(req, res);
      const action = permissions[method] ?? 'read';
      if (!isAllowed(member.role, 'compliance_portal', action)) {
        throw new ApiError(
          403,
          `You are not allowed to perform ${action} on the compliance portal`
        );
      }
      return await handler(req, res, {
        teamId: member.teamId,
        teamSlug: member.team.slug,
        actor: {
          userId: member.user.id,
          name: member.user.name ?? member.user.email ?? member.user.id,
        },
      });
    } catch (error) {
      return sendDocError(res, error, 'compliance-portal');
    }
  };

export { ok, body };
