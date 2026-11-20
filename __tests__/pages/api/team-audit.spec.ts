import handler from '@/pages/api/teams/[slug]';
import { throwIfNoTeamAccess, deleteTeam } from '@/models/team';
import { throwIfNotAllowed } from '@/models/user';
import { prepareAudit } from '@/lib/retraced';
import { ApiError } from '@/lib/errors';
import { createMockReq, createMockRes } from '../../helpers/mockReqRes';

jest.mock('../../../models/team', () => ({
  throwIfNoTeamAccess: jest.fn(),
  deleteTeam: jest.fn(),
  getTeam: jest.fn(),
  updateTeam: jest.fn(),
}));
jest.mock('../../../models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('../../../lib/retraced', () => ({
  sendAudit: jest.fn(),
  prepareAudit: jest.fn(),
}));
jest.mock('../../../lib/metrics', () => ({ recordMetric: jest.fn() }));
jest.mock('../../../lib/common', () => ({ validateDomain: () => true }));
const publish = jest.fn();
beforeEach(() => {
  jest.resetAllMocks();
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue({
    teamId: 'team-a',
    role: 'ADMIN',
    user: { id: 'actor-a' },
    team: { id: 'team-a', name: 'Test team' },
  });
  (prepareAudit as jest.Mock).mockResolvedValue(publish);
});
it('captures audit eligibility before deletion and publishes only after successful mutation', async () => {
  const res = createMockRes();
  await handler(
    createMockReq({ method: 'DELETE', query: { slug: 'team-a' } }),
    res
  );
  expect(res._getStatusCode()).toBe(200);
  expect(prepareAudit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'team.delete',
      crud: 'd',
      team: { id: 'team-a', name: 'Test team' },
    })
  );
  expect(
    (throwIfNotAllowed as jest.Mock).mock.invocationCallOrder[0]
  ).toBeLessThan((prepareAudit as jest.Mock).mock.invocationCallOrder[0]);
  expect((prepareAudit as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
    (deleteTeam as jest.Mock).mock.invocationCallOrder[0]
  );
  expect((deleteTeam as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
    publish.mock.invocationCallOrder[0]
  );
});
it('does not report a failed deletion', async () => {
  (deleteTeam as jest.Mock).mockRejectedValue(new Error('Deletion failed'));
  const res = createMockRes();
  await handler(
    createMockReq({ method: 'DELETE', query: { slug: 'team-a' } }),
    res
  );
  expect(res._getStatusCode()).toBe(500);
  expect(publish).not.toHaveBeenCalled();
});
it('does not prepare an event or delete anything for an unauthorized actor', async () => {
  (throwIfNotAllowed as jest.Mock).mockImplementation(() => {
    throw new ApiError(403, 'Forbidden');
  });
  const res = createMockRes();
  await handler(
    createMockReq({ method: 'DELETE', query: { slug: 'team-a' } }),
    res
  );
  expect(res._getStatusCode()).toBe(403);
  expect(prepareAudit).not.toHaveBeenCalled();
  expect(deleteTeam).not.toHaveBeenCalled();
});
