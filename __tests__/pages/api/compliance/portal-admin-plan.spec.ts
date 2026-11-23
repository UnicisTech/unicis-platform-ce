/** @jest-environment node */
jest.mock('lib/email/sendEmail', () => ({ sendEmail: jest.fn() }));
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';
import { asRole } from '../../../helpers/documentation';
import { portalRoute } from '../../../../lib/compliance-portal/api';

jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
jest.mock('models/compliance-portal', () => ({
  isTeamEntitled: jest.fn(),
}));

import { throwIfNoTeamAccess } from 'models/team';
import { isTeamEntitled } from 'models/compliance-portal';

const run = async (
  method: string,
  plan: 'COMMUNITY' | 'PREMIUM',
  options?: { allowWhenUnentitled?: boolean }
) => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER'));
  (isTeamEntitled as jest.Mock).mockResolvedValue(plan === 'PREMIUM');
  const handler = jest.fn().mockResolvedValue({});
  const route = portalRoute(
    { GET: handler, POST: handler },
    { POST: 'update' },
    options
  );
  const res = createMockRes();
  await route(
    createMockReq({ method, query: { slug: 'test-team' } } as never),
    res
  );
  return { res, handler };
};

describe('portalRoute plan gating', () => {
  it('blocks writes on the Community plan', async () => {
    const { res, handler } = await run('POST', 'COMMUNITY');
    expect(res._getStatusCode()).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('allows reads on Community so the settings page can show its upgrade notice', async () => {
    const { res, handler } = await run('GET', 'COMMUNITY');
    expect(res._getStatusCode()).not.toBe(403);
    expect(handler).toHaveBeenCalled();
  });

  it('allows writes on Premium', async () => {
    const { handler } = await run('POST', 'PREMIUM');
    expect(handler).toHaveBeenCalled();
  });

  it('lets the toggle route switch a portal off after a downgrade', async () => {
    const { handler } = await run('POST', 'COMMUNITY', {
      allowWhenUnentitled: true,
    });
    expect(handler).toHaveBeenCalled();
  });
});
