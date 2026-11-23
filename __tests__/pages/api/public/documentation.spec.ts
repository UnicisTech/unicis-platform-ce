import acknowledge from '../../../../pages/api/public/documentation/acknowledge';
import confirm from '../../../../pages/api/public/documentation/confirm';
import rosterConfirm from '../../../../pages/api/public/documentation/roster-confirm';
import file from '../../../../pages/api/public/documentation/file/[token]/[attachmentId]';
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';

jest.mock('lib/prisma', () => ({ prisma: {} }));
jest.mock('lib/svix', () => ({ sendEvent: jest.fn() }));
jest.mock('lib/notifications/notification-service', () => ({
  notificationService: { sendBulk: jest.fn() },
}));
jest.mock('models/properties', () => ({ updateTaskPropertiesById: jest.fn() }));
jest.mock('models/documentation-share', () => ({
  requestAcknowledgement: jest.fn(),
  confirmAcknowledgement: jest.fn(),
  confirmRosterAcknowledgement: jest.fn(),
  getPublicAttachment: jest.fn().mockResolvedValue(null),
}));

import { DocumentationError } from 'models/documentation-core';
import {
  confirmAcknowledgement,
  confirmRosterAcknowledgement,
  requestAcknowledgement,
} from 'models/documentation-share';

const token = 'A'.repeat(43);
const valid = {
  token,
  name: 'Jane Doe',
  email: 'jane@example.com',
  consent: true,
};

describe('token response headers (spec 7.5, acceptance 18)', () => {
  it.each([
    ['acknowledge', acknowledge, 'POST'],
    ['confirm', confirm, 'POST'],
    ['roster-confirm', rosterConfirm, 'POST'],
  ])('%s sets no-referrer, no-store and noindex', async (_n, h, method) => {
    const res = createMockRes();
    await (h as typeof acknowledge)(createMockReq({ method, body: {} }), res);
    const headers = res._getHeaders();
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['Cache-Control']).toBe('no-store');
    expect(headers['X-Robots-Tag']).toBe('noindex, nofollow');
  });
});

describe('scanner safety (spec 7.2, acceptance 13)', () => {
  it('a GET on the confirm endpoint never confirms', async () => {
    const res = createMockRes();
    await confirm(
      createMockReq({
        method: 'GET',
        query: { confirmToken: token },
        body: {},
      }),
      res
    );
    expect(res._getStatusCode()).toBe(405);
    expect(confirmAcknowledgement).not.toHaveBeenCalled();
  });

  it('HEAD and PUT do not confirm either', async () => {
    for (const method of ['HEAD', 'PUT', 'DELETE']) {
      const res = createMockRes();
      await confirm(
        createMockReq({ method, body: { confirmToken: token } }),
        res
      );
      expect(res._getStatusCode()).toBe(405);
    }
    expect(confirmAcknowledgement).not.toHaveBeenCalled();
  });

  it('only a POST with a token confirms, and expired or unknown tokens get distinct neutral codes', async () => {
    (confirmAcknowledgement as jest.Mock)
      .mockResolvedValueOnce({ state: 'confirmed' })
      .mockResolvedValueOnce({ state: 'expired' })
      .mockResolvedValueOnce({ state: 'invalid' });
    const codes: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = createMockRes();
      await confirm(
        createMockReq({
          method: 'POST',
          body: { confirmToken: token },
          headers: { 'user-agent': 'jest', 'x-forwarded-for': '203.0.113.9' },
        }),
        res
      );
      codes.push(res._getStatusCode());
    }
    expect(codes).toEqual([200, 410, 404]);
    expect(confirmAcknowledgement).toHaveBeenCalledWith(
      expect.objectContaining({
        confirmToken: token,
        ip: '203.0.113.9',
        userAgent: 'jest',
      })
    );
  });

  it('rejects a malformed body with 400', async () => {
    const res = createMockRes();
    await confirm(
      createMockReq({ method: 'POST', body: { confirmToken: 'short' } }),
      res
    );
    expect(res._getStatusCode()).toBe(400);
  });
});

describe('open link request', () => {
  beforeEach(() => jest.clearAllMocks());

  it('answers the same whether or not the email was already used', async () => {
    (requestAcknowledgement as jest.Mock).mockResolvedValue({ accepted: true });
    const a = createMockRes();
    await acknowledge(
      createMockReq({
        method: 'POST',
        body: valid,
        headers: { 'x-forwarded-for': '203.0.113.1' },
      }),
      a
    );
    const b = createMockRes();
    await acknowledge(
      createMockReq({
        method: 'POST',
        body: { ...valid, email: 'other@example.com' },
        headers: { 'x-forwarded-for': '203.0.113.2' },
      }),
      b
    );
    expect(a._getStatusCode()).toBe(202);
    expect(b._getStatusCode()).toBe(202);
    expect(a._getBody()).toEqual(b._getBody());
  });

  it('requires consent, a valid email and a name', async () => {
    for (const body of [
      { ...valid, consent: false },
      { ...valid, email: 'nope' },
      { ...valid, name: ' ' },
    ]) {
      const res = createMockRes();
      await acknowledge(
        createMockReq({
          method: 'POST',
          body,
          headers: { 'x-forwarded-for': '203.0.113.3' },
        }),
        res
      );
      expect(res._getStatusCode()).toBe(400);
    }
    expect(requestAcknowledgement).not.toHaveBeenCalled();
  });

  it('reports disabled sharing (no SMTP) clearly instead of failing silently', async () => {
    (requestAcknowledgement as jest.Mock).mockRejectedValue(
      new DocumentationError('SHARING_DISABLED_NO_EMAIL', 409)
    );
    const res = createMockRes();
    await acknowledge(
      createMockReq({
        method: 'POST',
        body: valid,
        headers: { 'x-forwarded-for': '203.0.113.4' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(503);
  });

  it('is rate limited by IP (429)', async () => {
    (requestAcknowledgement as jest.Mock).mockResolvedValue({ accepted: true });
    let last = 202;
    for (let i = 0; i < 25; i += 1) {
      const res = createMockRes();
      await acknowledge(
        createMockReq({
          method: 'POST',
          body: { ...valid, email: `u${i}@example.com` },
          headers: { 'x-forwarded-for': '198.51.100.77' },
        }),
        res
      );
      last = res._getStatusCode();
    }
    expect(last).toBe(429);
  });

  it('rejects other methods with 405', async () => {
    const res = createMockRes();
    await acknowledge(createMockReq({ method: 'GET' }), res);
    expect(res._getStatusCode()).toBe(405);
  });
});

describe('roster confirm and files', () => {
  it('confirms a roster recipient on POST only', async () => {
    (confirmRosterAcknowledgement as jest.Mock).mockResolvedValue({
      state: 'confirmed',
    });
    const res = createMockRes();
    await rosterConfirm(
      createMockReq({
        method: 'POST',
        body: { token, consent: true },
        headers: { 'x-forwarded-for': '203.0.113.5' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(200);
    const get = createMockRes();
    await rosterConfirm(createMockReq({ method: 'GET' }), get);
    expect(get._getStatusCode()).toBe(405);
  });

  it('serves files only for valid tokens (404 otherwise) with no-store', async () => {
    const res = createMockRes();
    await file(
      createMockReq({
        method: 'GET',
        query: { token, attachmentId: 'x' },
        headers: { 'x-forwarded-for': '203.0.113.6' },
      }),
      res
    );
    expect(res._getStatusCode()).toBe(404);
    expect(res._getHeaders()['Cache-Control']).toBe('no-store');
  });
});
