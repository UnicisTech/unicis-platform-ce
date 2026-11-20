/** @jest-environment node */
import invitationHandler from '@/pages/api/teams/[slug]/invitations';
import memberHandler from '@/pages/api/teams/[slug]/members';
import {
  createInvitation,
  acceptTeamInvitation,
  getInvitation,
  getInvitations,
  countInvitations,
  deleteInvitation,
} from '@/models/invitation';
import { updateTeamMemberRole } from '@/models/membership';
import { countTeamMembers, throwIfNoTeamAccess } from '@/models/team';
import { throwIfNotAllowed } from '@/models/user';
import { getSession } from '@/lib/session';
import { sendEvent } from '@/lib/svix';
import { sendTeamInviteEmail } from '@/lib/email/sendTeamInviteEmail';
import { sendAudit } from '@/lib/retraced';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { ApiError } from '@/lib/errors';
import { isAllowed } from '@/lib/permissions';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../models/invitation', () => ({
  createInvitation: jest.fn(),
  acceptTeamInvitation: jest.fn(),
  getInvitation: jest.fn(),
  getInvitations: jest.fn(),
  countInvitations: jest.fn(),
  deleteInvitation: jest.fn(),
}));
jest.mock('../../../models/membership', () => ({
  updateTeamMemberRole: jest.fn(),
}));
jest.mock('../../../models/team', () => ({
  throwIfNoTeamAccess: jest.fn(),
  countTeamMembers: jest.fn(),
  removeTeamMember: jest.fn(),
}));
jest.mock('../../../models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('../../../lib/prisma', () => ({
  prisma: { $transaction: jest.fn() },
}));
jest.mock('../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../lib/svix', () => ({ sendEvent: jest.fn() }));
jest.mock('../../../lib/email/sendTeamInviteEmail', () => ({
  sendTeamInviteEmail: jest.fn(),
}));
jest.mock('../../../lib/retraced', () => ({ sendAudit: jest.fn() }));
jest.mock('../../../lib/metrics', () => ({ recordMetric: jest.fn() }));
jest.mock('../../../lib/matomo/server', () => ({
  trackServerEvent: jest.fn(),
}));
const actor = {
  teamId: 'team-a',
  userId: 'actor-a',
  role: 'ADMIN',
  user: { id: 'actor-a' },
  team: {
    id: 'team-a',
    slug: 'team-a',
    subscription: { plan: 'ULTIMATE', status: 'ACTIVE' },
  },
};
const originalFleetToken = process.env.FLEET_SERVICE_TOKEN;
const originalFetch = global.fetch;
const fetchMock = jest.fn();
const invoke = async (
  handler: typeof invitationHandler,
  method: string,
  body: unknown = {},
  query: Record<string, string> = {}
) => {
  const res = createMockRes();
  await handler(
    createMockReq({ method, query: { slug: 'team-a', ...query }, body }),
    res
  );
  return res;
};
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.FLEET_SERVICE_TOKEN;
  global.fetch = fetchMock;
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(actor);
  (throwIfNotAllowed as jest.Mock).mockImplementation(
    (member, resource, action) => {
      if (!isAllowed(member.role, resource, action))
        throw new ApiError(403, 'Forbidden');
    }
  );
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'recipient-a' } });
  (countTeamMembers as jest.Mock).mockResolvedValue(1);
  (countInvitations as jest.Mock).mockResolvedValue(0);
  (getInvitations as jest.Mock).mockResolvedValue([]);
  (createInvitation as jest.Mock).mockResolvedValue({
    id: 'invite-a',
    token: 'TEST_ONLY_INVITATION',
  });
  (acceptTeamInvitation as jest.Mock).mockResolvedValue({
    teamId: 'team-a',
    member: { id: 'member-a' },
  });
});
afterAll(() => {
  global.fetch = originalFetch;
  if (originalFleetToken === undefined) delete process.env.FLEET_SERVICE_TOKEN;
  else process.env.FLEET_SERVICE_TOKEN = originalFleetToken;
});

it('passes authenticated scope to the invitation mutation and sends email only after commit', async () => {
  const res = await invoke(invitationHandler, 'POST', {
    email: 'person@example.invalid',
    role: 'MEMBER',
    teamId: 'other-team',
    plan: 'ULTIMATE',
  });
  expect(res._getStatusCode()).toBe(200);
  expect(createInvitation).toHaveBeenCalledWith({
    teamId: 'team-a',
    invitedBy: 'actor-a',
    email: 'person@example.invalid',
    role: 'MEMBER',
  });
  expect(
    (createInvitation as jest.Mock).mock.invocationCallOrder[0]
  ).toBeLessThan(
    (sendTeamInviteEmail as jest.Mock).mock.invocationCallOrder[0]
  );
});
it.each(['maxUsers', 'maxAdmins'] as const)(
  'returns structured %s denial before email, events or audit',
  async (quota) => {
    (createInvitation as jest.Mock).mockRejectedValue(
      new TeamQuotaError(quota, 10)
    );
    const res = await invoke(invitationHandler, 'POST', {
      email: 'person@example.invalid',
      role: 'ADMIN',
    });
    expect(res._getStatusCode()).toBe(403);
    expect(res._getBody().error).toMatchObject({
      code: 'TEAM_QUOTA_EXCEEDED',
      quota,
      limit: 10,
    });
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
    expect(sendEvent).not.toHaveBeenCalled();
    expect(sendAudit).not.toHaveBeenCalled();
  }
);
it('checks permissions before invitation mutations', async () => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue({
    ...actor,
    role: 'MEMBER',
  });
  expect(
    (
      await invoke(invitationHandler, 'POST', {
        email: 'person@example.invalid',
        role: 'ADMIN',
      })
    )._getStatusCode()
  ).toBe(403);
  expect(createInvitation).not.toHaveBeenCalled();
});
it('accepts through the atomic identity/token mutation before sending a member event', async () => {
  expect(
    (
      await invoke(invitationHandler, 'PUT', {
        inviteToken: 'TEST_ONLY_INVITATION',
        userId: 'other-user',
      })
    )._getStatusCode()
  ).toBe(200);
  expect(acceptTeamInvitation).toHaveBeenCalledWith({
    token: 'TEST_ONLY_INVITATION',
    userId: 'recipient-a',
    teamSlug: 'team-a',
  });
  expect(
    (acceptTeamInvitation as jest.Mock).mock.invocationCallOrder[0]
  ).toBeLessThan((sendEvent as jest.Mock).mock.invocationCallOrder[0]);
  expect(deleteInvitation).not.toHaveBeenCalled();
});
it('rejects anonymous acceptance without looking up or consuming a token', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect(
    (
      await invoke(invitationHandler, 'PUT', {
        inviteToken: 'TEST_ONLY_INVITATION',
      })
    )._getStatusCode()
  ).toBe(401);
  expect(acceptTeamInvitation).not.toHaveBeenCalled();
  expect(getInvitation).not.toHaveBeenCalled();
});
it('leaves denied acceptance free of downstream member events', async () => {
  (acceptTeamInvitation as jest.Mock).mockRejectedValue(
    new TeamQuotaError('maxUsers', 10)
  );
  expect(
    (
      await invoke(invitationHandler, 'PUT', {
        inviteToken: 'TEST_ONLY_INVITATION',
      })
    )._getStatusCode()
  ).toBe(403);
  expect(sendEvent).not.toHaveBeenCalled();
  expect(deleteInvitation).not.toHaveBeenCalled();
});
it('keeps invitation inspection and explicit cancellation available', async () => {
  expect((await invoke(invitationHandler, 'GET'))._getStatusCode()).toBe(200);
  (getInvitation as jest.Mock).mockResolvedValue({
    id: 'invite-a',
    teamId: 'team-a',
    invitedBy: 'actor-a',
  });
  expect(
    (
      await invoke(invitationHandler, 'DELETE', {}, { id: 'invite-a' })
    )._getStatusCode()
  ).toBe(200);
  expect(deleteInvitation).toHaveBeenCalledWith({ id: 'invite-a' });
  expect(createInvitation).not.toHaveBeenCalled();
});
it('routes role changes through the team-bound update-only mutation', async () => {
  (updateTeamMemberRole as jest.Mock).mockResolvedValue({
    id: 'member-a',
    role: 'MEMBER',
  });
  expect(
    (
      await invoke(memberHandler, 'PATCH', {
        memberId: 'target-a',
        role: 'MEMBER',
        teamId: 'other-team',
      })
    )._getStatusCode()
  ).toBe(200);
  expect(updateTeamMemberRole).toHaveBeenCalledWith(
    'team-a',
    'target-a',
    'MEMBER'
  );
});
it('does not synchronize Fleet or audit a rejected promotion', async () => {
  process.env.FLEET_SERVICE_TOKEN = 'TEST_ONLY_FLEET_TOKEN';
  (updateTeamMemberRole as jest.Mock).mockRejectedValue(
    new TeamQuotaError('maxAdmins', 1)
  );
  expect(
    (
      await invoke(memberHandler, 'PATCH', {
        memberId: 'target-a',
        role: 'ADMIN',
      })
    )._getStatusCode()
  ).toBe(403);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(sendAudit).not.toHaveBeenCalled();
});
it('preserves a bounded concurrency conflict as a retryable HTTP response', async () => {
  (updateTeamMemberRole as jest.Mock).mockRejectedValue(
    new ApiError(409, 'Team usage changed concurrently. Please retry.')
  );
  expect(
    (
      await invoke(memberHandler, 'PATCH', {
        memberId: 'target-a',
        role: 'ADMIN',
      })
    )._getStatusCode()
  ).toBe(409);
});
it('requires existing permissions before role updates', async () => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue({
    ...actor,
    role: 'AUDITOR',
  });
  expect(
    (
      await invoke(memberHandler, 'PATCH', {
        memberId: 'target-a',
        role: 'ADMIN',
      })
    )._getStatusCode()
  ).toBe(403);
  expect(updateTeamMemberRole).not.toHaveBeenCalled();
});
