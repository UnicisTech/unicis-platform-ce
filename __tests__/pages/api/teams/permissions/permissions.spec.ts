/** @jest-environment node */
import { getTeamEntitlement } from '@/lib/licensing/access';
import handler from '@/pages/api/teams/[slug]/permissions';
import { createMockReq, createMockRes } from '../../../../helpers/mockReqRes';
import { asRole } from '../../../../helpers/documentation';

jest.mock('lib/licensing/access', () => ({ getTeamEntitlement: jest.fn() }));
jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
import { throwIfNoTeamAccess } from 'models/team';

const resources = async (
  plan: 'COMMUNITY' | 'PREMIUM' | 'ULTIMATE',
  role: 'OWNER' | 'AUDITOR' = 'OWNER'
) => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
  (getTeamEntitlement as jest.Mock).mockResolvedValue({ tier: plan });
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

  it('drops the incident permission on the Community plan only', async () => {
    expect(await resources('COMMUNITY')).not.toContain('incident');
    expect(await resources('PREMIUM')).toContain('incident');
    expect(await resources('ULTIMATE')).toContain('incident');
  });

  it('keeps read-only incident access for Auditors on paid plans', async () => {
    expect(await resources('PREMIUM', 'AUDITOR')).toContain('incident');
  });
});
