/** @jest-environment node */
import handler from '@/pages/api/teams/[slug]/permissions';
import { createMockReq, createMockRes } from '../../../../helpers/mockReqRes';
import { asRole } from '../../../../helpers/documentation';

jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
import { throwIfNoTeamAccess } from 'models/team';

const resources = async (plan: 'COMMUNITY' | 'PREMIUM') => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER', plan));
  const res = createMockRes();
  await handler(
    createMockReq({ method: 'GET', query: { slug: 'test-team' } }),
    res
  );
  return (res._getBody().data as { resource: string }[]).map((p) => p.resource);
};

describe('/api/teams/[slug]/permissions', () => {
  it('drops the documentation permission on the Community plan', async () => {
    expect(await resources('COMMUNITY')).not.toContain('documentation');
  });

  it('keeps it on Premium', async () => {
    expect(await resources('PREMIUM')).toContain('documentation');
  });
});
