/** @jest-environment node */

import {
  serializeExpiredFleetAccessTokenCookies,
  serializeFleetAccessTokenCookie,
} from '@/lib/fleet/cookies';

describe('Fleet access cookies', () => {
  it('serializes access tokens as HttpOnly same-site cookies', () => {
    const cookie = serializeFleetAccessTokenCookie(
      'token+with/special=characters',
      '2030-01-01T00:00:00.000Z'
    );

    expect(cookie).toContain('token%2Bwith%2Fspecial%3Dcharacters');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Expires=Tue, 01 Jan 2030 00:00:00 GMT');
  });

  it('expires every supported Fleet token cookie name', () => {
    const cookies = serializeExpiredFleetAccessTokenCookies();

    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain('Max-Age=0');
    expect(cookies[0]).toContain('HttpOnly');
  });
});
