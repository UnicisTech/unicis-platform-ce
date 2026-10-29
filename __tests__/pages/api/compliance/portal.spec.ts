/** @jest-environment node */
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';
import handler from '../../../../pages/api/compliance/[slug]';

jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('models/compliance-portal', () => ({
  resolvePublicPortal: jest.fn(),
}));
jest.mock('lib/compliance-portal/limit', () => ({
  allowPublicRequest: jest.fn(),
}));

import { resolvePublicPortal } from 'models/compliance-portal';
import { allowPublicRequest } from 'lib/compliance-portal/limit';
import { isAllowed } from '../../../../models/user';

const call = async (method: string, slug = 'abcdefghij23') => {
  const req = createMockReq({ method, query: { slug } } as never);
  const res = createMockRes();
  await handler(req, res);
  return res;
};

describe('GET /api/compliance/[slug]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (allowPublicRequest as jest.Mock).mockResolvedValue(true);
  });

  it('returns the DTO for a live portal', async () => {
    (resolvePublicPortal as jest.Mock).mockResolvedValue({
      teamId: 't',
      view: { team: { name: 'Acme' }, generatedAt: 'now' },
    });
    const res = await call('GET');
    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({
      team: { name: 'Acme' },
      generatedAt: 'now',
    });
  });

  it('answers unknown, retired, disabled and non-entitled portals with the same 404', async () => {
    (resolvePublicPortal as jest.Mock).mockResolvedValue(null);
    const a = await call('GET', 'unknownslug2');
    const b = await call('GET', 'retiredslug2');
    expect(a._getStatusCode()).toBe(404);
    expect(b._getStatusCode()).toBe(404);
    expect(a._getBody()).toEqual(b._getBody());
  });

  it('rate limits per IP', async () => {
    (allowPublicRequest as jest.Mock).mockResolvedValue(false);
    expect((await call('GET'))._getStatusCode()).toBe(429);
    expect(resolvePublicPortal).not.toHaveBeenCalled();
  });

  it('only allows GET', async () => {
    const res = await call('POST');
    expect(res._getStatusCode()).toBe(405);
    expect(res._getHeaders().Allow).toEqual(['GET']);
  });
});

describe('compliance_portal permissions', () => {
  it('lets only owner and admin change it; all roles read it', () => {
    expect(isAllowed('OWNER', 'compliance_portal', 'update')).toBe(true);
    expect(isAllowed('ADMIN', 'compliance_portal', 'update')).toBe(true);
    expect(isAllowed('MEMBER', 'compliance_portal', 'update')).toBe(false);
    expect(isAllowed('AUDITOR', 'compliance_portal', 'update')).toBe(false);
    for (const r of ['OWNER', 'ADMIN', 'MEMBER', 'AUDITOR'] as const) {
      expect(isAllowed(r, 'compliance_portal', 'read')).toBe(true);
    }
  });
});
