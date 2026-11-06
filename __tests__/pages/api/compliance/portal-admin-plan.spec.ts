/** @jest-environment node */
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';
import { asRole } from '../../../helpers/documentation';
import { portalRoute } from '../../../../lib/compliance-portal/api';

jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('models/team', () => ({ throwIfNoTeamAccess: jest.fn() }));
jest.mock('models/compliance-portal', () => {
  const { getCurrentPlan, subscriptions } = jest.requireActual(
    '../../../../lib/subscriptions'
  );
  return {
    isPlanEntitled: (subscription: never) =>
      subscriptions[getCurrentPlan(subscription)].teamFeatures
        .compliancePortal === true,
  };
});

import { throwIfNoTeamAccess } from 'models/team';

const run = async (
  method: string,
  plan: 'COMMUNITY' | 'PREMIUM',
  options?: { allowWhenUnentitled?: boolean }
) => {
  (throwIfNoTeamAccess as jest.Mock).mockResolvedValue(asRole('OWNER', plan));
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
