/** @jest-environment node */
import { getToken } from 'next-auth/jwt';
import { NextRequest } from 'next/server';

import middleware from '../middleware';

jest.mock('next-auth/jwt', () => ({ getToken: jest.fn() }));

const request = (pathname: string) =>
  new NextRequest(new URL(pathname, 'http://localhost:4002'), {
    headers: { cookie: 'next-auth.session-token=test-token' },
  });

describe('Middleware route authorization', () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    (getToken as jest.Mock).mockResolvedValue(null);
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
    } as Response);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    '/api/hello',
    '/api/health',
    '/api/auth',
    '/api/auth/session',
    '/api/oauth/token',
    '/api/scim/v2.0/Users',
    '/auth',
    '/auth/',
    '/auth/login',
    '/auth/reset-password/token',
    '/invitations/token',
    '/api/invitations/token',
    '/terms-condition',
  ])('allows the public route %s without a token', async (pathname) => {
    const response = await middleware(request(pathname));

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(getToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    '/authentic',
    '/api/authentication/session',
    '/auth/.hidden',
    '/invitations/token/extra',
    '/invitations/.hidden',
    '/api/invitations/token/extra',
    '/terms-condition/extra',
    '/account/settings',
    '/teams/acme/asset',
    '/teams/acme/asset-management/packs',
    '/teams/acme/tasks',
  ])('requires a token for %s', async (pathname) => {
    const response = await middleware(request(pathname));
    const redirect = new URL(response.headers.get('location')!);

    expect(response.status).toBe(307);
    expect(redirect.pathname).toBe('/auth/login');
    expect(redirect.searchParams.has('callbackUrl')).toBe(true);
    expect(getToken).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    '/teams/acme/asset',
    '/teams/acme/asset/',
    '/teams/acme/asset/node',
    '/teams/acme/asset/node/details',
    '/teams/acme/asset-management',
    '/teams/acme/asset-management/packs',
  ])(
    'preserves authenticated Asset reading without a billing redirect: %s',
    async (pathname) => {
      (getToken as jest.Mock).mockResolvedValue({ sub: 'user-1' });

      const response = await middleware(request(pathname));

      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    '/teams/acme/assets/node',
    '/teams/acme/asset-manager/node',
    '/teams/acme/tasks',
    '/teams/acme/settings',
  ])('does not apply an asset plan check to %s', async (pathname) => {
    (getToken as jest.Mock).mockResolvedValue({ sub: 'user-1' });

    const response = await middleware(request(pathname));

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps read pages available independently of an unreachable plan service', async () => {
    (getToken as jest.Mock).mockResolvedValue({ sub: 'user-1' });
    fetchMock.mockRejectedValue(new Error('Connection failed'));

    const response = await middleware(request('/teams/acme/asset/node'));

    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
