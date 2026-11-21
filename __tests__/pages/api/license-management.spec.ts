/** @jest-environment node */
import license, { config } from '@/pages/api/teams/[slug]/license';
import recheck from '@/pages/api/teams/[slug]/license/recheck';
import offline, {
  config as offlineConfig,
} from '@/pages/api/teams/[slug]/license/offline';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getLicenseRuntime } from '@/lib/licensing/runtime';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../lib/prisma', () => ({
  prisma: { teamMember: { findFirst: jest.fn() } },
}));
jest.mock('../../../lib/licensing/runtime', () => ({
  getLicenseRuntime: jest.fn(),
}));

it('wires both routes without Next body parsing', () => {
  expect(typeof license).toBe('function');
  expect(typeof recheck).toBe('function');
  expect(typeof offline).toBe('function');
  expect(offlineConfig.api.bodyParser).toBe(false);
  expect(config.api.bodyParser).toBe(false);
});
it('queries the real user membership with the requested slug before loading state', async () => {
  (getSession as jest.Mock).mockResolvedValue({
    user: { id: 'actual-session-user' },
  });
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
    teamId: 'db-team-id',
    role: 'ADMIN',
  });
  const status = jest.fn().mockResolvedValue({ teamId: 'db-team-id' });
  (getLicenseRuntime as jest.Mock).mockReturnValue({ status });
  const res = createMockRes();
  await license(createMockReq({ query: { slug: 'requested-slug' } }), res);
  expect(prisma.teamMember.findFirst).toHaveBeenCalledWith({
    where: { userId: 'actual-session-user', team: { slug: 'requested-slug' } },
    select: { teamId: true, role: true },
  });
  expect(status).toHaveBeenCalledWith('db-team-id');
  expect(res._getStatusCode()).toBe(200);
});
