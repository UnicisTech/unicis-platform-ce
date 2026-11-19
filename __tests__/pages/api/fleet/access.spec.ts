/** @jest-environment node */

import access from '../../../../pages/api/fleet/access';
import logout from '../../../../pages/api/fleet/access/logout';
import changePassword from '../../../../pages/api/fleet/change-password';
import { getSession } from '../../../../lib/session';
import { prisma } from '../../../../lib/prisma';
import { createMockReq, createMockRes } from '../../../helpers/mockReqRes';

jest.mock('../../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
  },
}));

const mockedSession = getSession as jest.Mock;
const mockedUser = prisma.user.findUnique as jest.Mock;

describe('Fleet access cookie flow', () => {
  const originalFleetApiUrl = process.env.FLEET_API_URL;
  const originalFleetServiceToken = process.env.FLEET_SERVICE_TOKEN;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.FLEET_API_URL = 'https://fleet.example.test';
    process.env.FLEET_SERVICE_TOKEN = 'TEST_ONLY_FLEET_PASSWORD_SERVICE';
    mockedSession.mockResolvedValue({ user: { id: 'user-1' } });
    mockedUser.mockResolvedValue({ email: 'session-user@example.com' });
    global.fetch = jest.fn();
  });

  afterAll(() => {
    if (originalFleetApiUrl === undefined) delete process.env.FLEET_API_URL;
    else process.env.FLEET_API_URL = originalFleetApiUrl;
    if (originalFleetServiceToken === undefined)
      delete process.env.FLEET_SERVICE_TOKEN;
    else process.env.FLEET_SERVICE_TOKEN = originalFleetServiceToken;
    global.fetch = originalFetch;
  });

  it('rejects login without a platform session', async () => {
    mockedSession.mockResolvedValue(null);
    const req = createMockReq({
      method: 'POST',
      body: { password: 'password' },
    });
    const res = createMockRes();

    await access(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('uses the session user and stores the Fleet token only in HttpOnly cookie', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(
        JSON.stringify({
          msg: 'Access granted',
          access_token: 'jwt-that-must-not-reach-browser',
          refresh_token: 'refresh-that-must-not-reach-browser',
          is_temporary_password: false,
          fleet_access: {
            secret_key: 'secret+key/value',
            is_active: true,
            expiration_date: '2030-01-01T00:00:00.000Z',
          },
        }),
        { status: 200 }
      )
    );
    const req = createMockReq({
      method: 'POST',
      body: {
        email: 'attacker-controlled@example.com',
        password: 'password',
      },
    });
    const res = createMockRes();

    await access(req, res);

    const [, options] = (global.fetch as jest.Mock).mock.calls[0];
    const upstreamBody = JSON.parse(options.body);
    const responseBody = res._getBody();
    const setCookie = String(res._getHeaders()['Set-Cookie']);

    expect(upstreamBody.email).toBe('session-user@example.com');
    expect(setCookie).toContain(
      'unicis-fleet-access-token=secret%2Bkey%2Fvalue'
    );
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(JSON.stringify(responseBody)).not.toContain('secret_key');
    expect(JSON.stringify(responseBody)).not.toContain('access_token');
    expect(JSON.stringify(responseBody)).not.toContain('refresh_token');
  });

  it('expires an existing cookie when Fleet rejects login', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ msg: 'Invalid credentials' }), {
        status: 401,
      })
    );
    const req = createMockReq({
      method: 'POST',
      body: { password: 'wrong-password' },
    });
    const res = createMockRes();

    await access(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(String(res._getHeaders()['Set-Cookie'])).toContain('Max-Age=0');
  });

  it('does not persist a token while a temporary password must be changed', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(
        JSON.stringify({
          is_temporary_password: true,
          fleet_access: {
            secret_key: 'temporary-secret',
            is_active: true,
          },
        }),
        { status: 200 }
      )
    );
    const req = createMockReq({
      method: 'POST',
      body: { password: 'temporary-password' },
    });
    const res = createMockRes();

    await access(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(String(res._getHeaders()['Set-Cookie'])).toContain('Max-Age=0');
    expect(JSON.stringify(res._getBody())).not.toContain('temporary-secret');
  });

  it('clears the HttpOnly cookie through the logout endpoint', async () => {
    const req = createMockReq({ method: 'POST' });
    const res = createMockRes();

    await logout(req, res);

    expect(res._getStatusCode()).toBe(204);
    expect(String(res._getHeaders()['Set-Cookie'])).toContain('HttpOnly');
    expect(String(res._getHeaders()['Set-Cookie'])).toContain('Max-Age=0');
  });

  it('rejects password changes without a platform session', async () => {
    mockedSession.mockResolvedValue(null);
    const req = createMockReq({
      method: 'POST',
      body: { oldPassword: 'old-password', newPassword: 'new-password' },
    });
    const res = createMockRes();

    await changePassword(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('changes the password only for the session user email', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    const req = createMockReq({
      method: 'POST',
      body: {
        email: 'attacker-controlled@example.com',
        oldPassword: 'old-password',
        newPassword: 'new-password',
      },
    });
    const res = createMockRes();

    await changePassword(req, res);

    const [, options] = (global.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(options.body).email).toBe('session-user@example.com');
    expect(res._getStatusCode()).toBe(200);
  });
});
