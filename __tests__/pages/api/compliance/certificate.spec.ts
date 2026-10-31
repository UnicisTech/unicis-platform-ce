/** @jest-environment node */
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';
import handler from '../../../../pages/api/compliance/[slug]/certificates/[frameworkKey]';

jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('models/compliance-portal', () => ({
  getPublicCertificate: jest.fn(),
}));
jest.mock('lib/compliance-portal/limit', () => ({
  allowPublicRequest: jest.fn(),
}));

import { getPublicCertificate } from 'models/compliance-portal';
import { allowPublicRequest } from 'lib/compliance-portal/limit';

const call = async (method = 'GET') => {
  const req = createMockReq({
    method,
    query: { slug: 'abcdefghij23', frameworkKey: 'iso-2022' },
  } as never);
  const res = createMockRes();
  await handler(req, res);
  return res;
};

describe('GET /api/compliance/[slug]/certificates/[frameworkKey]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (allowPublicRequest as jest.Mock).mockResolvedValue(true);
  });

  it('serves the PDF as a sandboxed attachment', async () => {
    (getPublicCertificate as jest.Mock).mockResolvedValue({
      filename: 'ISO 27001.pdf',
      size: 4,
      data: new Uint8Array([1, 2, 3, 4]),
    });
    const res = await call();
    expect(res._getStatusCode()).toBe(200);
    const h = res._getHeaders();
    expect(h['Content-Type']).toBe('application/pdf');
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(String(h['Content-Disposition'])).toContain('attachment');
    expect(String(h['Content-Disposition'])).toContain('ISO%2027001.pdf');
    expect(h['Content-Security-Policy']).toContain('sandbox');
  });

  it('is a plain 404 whenever nothing is offered', async () => {
    (getPublicCertificate as jest.Mock).mockResolvedValue(null);
    const res = await call();
    expect(res._getStatusCode()).toBe(404);
    expect(res._getBody()).toEqual({ error: { message: 'Not found' } });
  });

  it('rate limits and rejects other methods', async () => {
    (allowPublicRequest as jest.Mock).mockResolvedValue(false);
    expect((await call())._getStatusCode()).toBe(429);
    expect(getPublicCertificate).not.toHaveBeenCalled();
    expect((await call('POST'))._getStatusCode()).toBe(405);
  });
});
