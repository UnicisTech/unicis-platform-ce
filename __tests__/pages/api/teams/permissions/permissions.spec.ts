/** @jest-environment node */
import { getTeamEntitlement } from '@/lib/licensing/access';
import { prisma } from '@/lib/prisma';
import handler from '@/pages/api/teams/[slug]/permissions';
import { createMockReq, createMockRes } from '../../../../helpers/mockReqRes';
import { asRole } from '../../../../helpers/documentation';

jest.mock('lib/licensing/access', () => ({ getTeamEntitlement: jest.fn() }));
jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
jest.mock('lib/prisma', () => ({
  prisma: { documentation: { findFirst: jest.fn() } },
}));
import { throwIfNoTeamAccess } from 'models/team';

const grants = async (
  plan: 'COMMUNITY' | 'PREMIUM' | 'ULTIMATE',
  role: 'OWNER' | 'AUDITOR' | 'MEMBER' = 'OWNER'
) => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole(role));
  (getTeamEntitlement as jest.Mock).mockResolvedValue({ tier: plan });
  const res = createMockRes();
  await handler(
    createMockReq({ method: 'GET', query: { slug: 'test-team' } }),
    res
  );
  return res._getBody().data as { resource: string; actions: string[] | '*' }[];
};

const resources = async (...args: Parameters<typeof grants>) =>
  (await grants(...args)).map((p) => p.resource);

describe('/api/teams/[slug]/permissions', () => {
  beforeEach(() => {
    (prisma.documentation.findFirst as jest.Mock).mockResolvedValue(null);
  });

  it('hides Policy Hub from Community members without visible documents', async () => {
    expect(await resources('COMMUNITY')).not.toContain('documentation');
  });

  it.each([
    ['OWNER', ['read', 'view_acknowledgements']],
    ['AUDITOR', ['read', 'view_acknowledgements']],
    ['MEMBER', ['read']],
  ] as const)(
    'preserves only authorized history on Community for %s',
    async (role, actions) => {
      (prisma.documentation.findFirst as jest.Mock).mockResolvedValue({
        id: 'existing',
      });
      expect(
        (await grants('COMMUNITY', role)).find(
          (p) => p.resource === 'documentation'
        )
      ).toEqual({ resource: 'documentation', actions });
    }
  );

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
