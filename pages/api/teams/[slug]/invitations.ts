import { sendTeamInviteEmail } from '@/lib/email/sendTeamInviteEmail';
import { ApiError } from '@/lib/errors';
import { sendAudit } from '@/lib/retraced';
import { getSession } from '@/lib/session';
import { sendEvent } from '@/lib/svix';
import {
  createInvitation,
  deleteInvitation,
  getInvitation,
  getInvitations,
  countInvitations,
  acceptTeamInvitation,
} from 'models/invitation';
import { countTeamMembers, throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import type { NextApiRequest, NextApiResponse } from 'next';
import { recordMetric } from '@/lib/metrics';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { serializeForApi } from '@/lib/serialize';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';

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
      case 'PUT':
        await handlePUT(req, res);
        break;
      case 'DELETE':
        await handleDELETE(req, res);
        break;
      default:
        res.setHeader('Allow', 'GET, POST, PUT, DELETE');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch (error: any) {
    const message = error.message || 'Something went wrong';
    const status = error.status || 500;

    res.status(status).json({
      error: {
        message,
        ...(error instanceof TeamQuotaError
          ? { code: error.code, quota: error.quota, limit: error.limit }
          : {}),
      },
    });
  }
}

const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team_invitation', 'create');

  const { email, role } = req.body;

  // These counts drive the existing activation metric only. Authoritative
  // limits, reservations and duplicate checks run in createInvitation's tx.
  const invitationsAmount = await countInvitations(teamMember.teamId);
  const membersAmount = await countTeamMembers({
    where: { teamId: teamMember.teamId },
  });

  const invitation = await createInvitation({
    teamId: teamMember.teamId,
    invitedBy: teamMember.userId,
    email,
    role,
  });

  await sendEvent(teamMember.teamId, 'invitation.created', invitation);

  await sendTeamInviteEmail(teamMember.team, invitation);

  void sendAudit({
    action: 'member.invitation.create',
    crud: 'c',
    user: teamMember.user,
    team: teamMember.team,
  });

  recordMetric('invitation.created');

  // Activation funnel: only the team's very first invitation counts.
  if (invitationsAmount === 0 && membersAmount === 1) {
    trackServerEvent(MatomoEvent.FirstUserInvited);
  }

  res.status(200).json({ data: serializeForApi(invitation) });
};

const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team_invitation', 'read');

  const invitations = await getInvitations(teamMember.teamId);

  recordMetric('invitation.fetched');

  res.status(200).json({ data: serializeForApi(invitations) });
};

// Delete an invitation
const handleDELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team_invitation', 'delete');

  const { id } = req.query as { id: string };

  const invitation = await getInvitation({ id });

  if (
    invitation.invitedBy != teamMember.user.id ||
    invitation.teamId != teamMember.teamId
  ) {
    throw new ApiError(
      400,
      `You don't have permission to delete this invitation.`
    );
  }

  await deleteInvitation({ id });

  void sendAudit({
    action: 'member.invitation.delete',
    crud: 'd',
    user: teamMember.user,
    team: teamMember.team,
  });

  await sendEvent(teamMember.teamId, 'invitation.removed', invitation);

  recordMetric('invitation.removed');

  res.status(200).json({ data: {} });
};

// Accept an invitation to an organization
const handlePUT = async (req: NextApiRequest, res: NextApiResponse) => {
  const { inviteToken } = req.body as { inviteToken: string };

  const session = await getSession(req, res);
  if (!session?.user?.id) throw new ApiError(401, 'Unauthorized');
  const { teamId, member } = await acceptTeamInvitation({
    token: inviteToken,
    userId: session.user.id,
    teamSlug: req.query.slug as string,
  });

  await sendEvent(teamId, 'member.created', member);
  recordMetric('member.created');
  res.status(200).json({ data: {} });
};
