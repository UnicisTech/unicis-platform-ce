/** @jest-environment node */
import { createHmac } from 'node:crypto';
import scimHandler from '@/pages/api/scim/v2.0/[...directory]';
import webhookHandler from '@/pages/api/webhooks/dsync';
import { handleEvents } from '@/lib/jackson/dsyncEvents';
import {
  addTeamMember,
  removeTeamMember,
  countTeamMembers,
} from '@/models/team';
import { upsertUser, getUser, updateUser } from '@/models/user';
import jackson from '@/lib/jackson';
import env from '@/lib/env';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../lib/prisma', () => ({ prisma: {} }));
jest.mock('../../../models/team', () => ({
  addTeamMember: jest.fn(),
  removeTeamMember: jest.fn(),
  countTeamMembers: jest.fn(),
}));
jest.mock('../../../models/user', () => ({
  upsertUser: jest.fn(),
  getUser: jest.fn(),
  updateUser: jest.fn(),
  deleteUser: jest.fn(),
}));
jest.mock('../../../lib/jackson', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('../../../lib/env', () => ({
  __esModule: true,
  default: {
    teamFeatures: { dsync: true },
    jackson: { dsync: { webhook_secret: 'TEST_ONLY_DSYNC_SECRET' } },
  },
}));
jest.mock('../../../lib/server-common', () => ({
  extractAuthToken: () => 'TEST_ONLY_SCIM_SECRET',
}));
const event = (action: string, active = true) =>
  ({
    event: action,
    tenant: 'team-a',
    data: {
      id: 'external-a',
      email: 'person@example.invalid',
      first_name: 'Test',
      last_name: 'User',
      active,
    },
  }) as Parameters<typeof handleEvents>[0];
const handleRequest = jest.fn();
const quota = new TeamQuotaError('maxUsers', 10);
beforeEach(() => {
  jest.clearAllMocks();
  env.teamFeatures.dsync = true;
  (upsertUser as jest.Mock).mockResolvedValue({ id: 'user-a' });
  (getUser as jest.Mock).mockResolvedValue({
    id: 'user-a',
    email: 'person@example.invalid',
  });
  (countTeamMembers as jest.Mock).mockResolvedValue(1);
  (addTeamMember as jest.Mock).mockResolvedValue({ id: 'member-a' });
  (jackson as jest.Mock).mockResolvedValue({
    directorySync: { requests: { handle: handleRequest } },
  });
  handleRequest.mockImplementation(async (_request, callback) => {
    await callback(event('user.created'));
    return { status: 201, data: { id: 'external-a' } };
  });
});
it.each(['user.created', 'user.updated'])(
  'routes %s and reactivation through shared membership quotas',
  async (action) => {
    await handleEvents(event(action));
    expect(addTeamMember).toHaveBeenCalledWith('team-a', 'user-a', 'MEMBER');
  }
);
it('propagates denied provisioning instead of swallowing it', async () => {
  (addTeamMember as jest.Mock).mockRejectedValue(quota);
  await expect(handleEvents(event('user.created'))).rejects.toBe(quota);
});
it('keeps explicit deactivation available without quota admission', async () => {
  await handleEvents(event('user.updated', false));
  expect(removeTeamMember).toHaveBeenCalledWith('team-a', 'user-a');
  expect(addTeamMember).not.toHaveBeenCalled();
  expect(updateUser).not.toHaveBeenCalled();
});
it('returns a SCIM error for rejected provisioning with parsed JSON body', async () => {
  (addTeamMember as jest.Mock).mockRejectedValue(quota);
  const res = createMockRes();
  await scimHandler(
    createMockReq({
      method: 'POST',
      query: { directory: ['directory-a', 'Users'] },
      body: { userName: 'person@example.invalid' },
    }),
    res
  );
  expect(res._getStatusCode()).toBe(403);
  expect(res._getBody()).toMatchObject({
    schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
    status: '403',
    detail: quota.message,
  });
  expect(handleRequest).toHaveBeenCalledWith(
    expect.objectContaining({
      body: { userName: 'person@example.invalid' },
      apiSecret: 'TEST_ONLY_SCIM_SECRET',
    }),
    handleEvents
  );
});
it('honors deployment disablement before SCIM processing', async () => {
  env.teamFeatures.dsync = false;
  const res = createMockRes();
  await scimHandler(
    createMockReq({ query: { directory: ['directory-a', 'Users'] } }),
    res
  );
  expect(res._getStatusCode()).toBe(404);
  expect(jackson).not.toHaveBeenCalled();
  expect(addTeamMember).not.toHaveBeenCalled();
});
it('rejects malformed JSON without calling the provider request handler', async () => {
  const res = createMockRes();
  await scimHandler(
    createMockReq({
      method: 'POST',
      query: { directory: ['directory-a', 'Users'] },
      body: '{',
    }),
    res
  );
  expect(res._getStatusCode()).toBe(400);
  expect(handleRequest).not.toHaveBeenCalled();
});
it('does not expose internal provider errors to a SCIM caller', async () => {
  handleRequest.mockRejectedValue(new Error('TEST_ONLY_PROVIDER_SECRET'));
  const res = createMockRes();
  await scimHandler(
    createMockReq({
      method: 'POST',
      query: { directory: ['directory-a', 'Users'] },
      body: {},
    }),
    res
  );
  expect(res._getStatusCode()).toBe(500);
  expect(res._getBody().detail).toBe('Directory provisioning failed.');
});
it('returns a non-success webhook response when a signed event exceeds quota', async () => {
  (addTeamMember as jest.Mock).mockRejectedValue(quota);
  const body = event('user.created'),
    timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', 'TEST_ONLY_DSYNC_SECRET')
    .update(`${timestamp}.${JSON.stringify(body)}`)
    .digest('hex');
  const res = createMockRes();
  await webhookHandler(
    createMockReq({
      method: 'POST',
      headers: { 'boxyhq-signature': `t=${timestamp},s=${signature}` },
      body,
    }),
    res
  );
  expect(res._getStatusCode()).toBe(403);
  expect(res._getBody().error).toMatchObject({
    code: 'TEAM_QUOTA_EXCEEDED',
    quota: 'maxUsers',
    limit: 10,
  });
});
