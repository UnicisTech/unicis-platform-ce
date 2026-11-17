import type { NextApiResponse } from 'next';

export const fleetAccessTokenCookieName = 'unicis-fleet-access-token';

export const legacyFleetAccessTokenCookieName = 'unicis-fleet-access-token';

export const fleetAuthExpiredEventName = 'unicis:fleet-auth-expired';

const DEFAULT_FLEET_COOKIE_MAX_AGE = 90 * 24 * 60 * 60;

const getCookieNames = () =>
  Array.from(
    new Set([fleetAccessTokenCookieName, legacyFleetAccessTokenCookieName])
  );

const getSecureAttribute = () =>
  process.env.NODE_ENV === 'production' ? '; Secure' : '';

const getTokenExpiration = (expirationDate?: string) => {
  const parsedExpiration = expirationDate
    ? new Date(expirationDate)
    : new Date(Date.now() + DEFAULT_FLEET_COOKIE_MAX_AGE * 1000);

  return Number.isNaN(parsedExpiration.getTime())
    ? new Date(Date.now() + DEFAULT_FLEET_COOKIE_MAX_AGE * 1000)
    : parsedExpiration;
};

export const serializeFleetAccessTokenCookie = (
  token: string,
  expirationDate?: string
) => {
  const expires = getTokenExpiration(expirationDate);
  const maxAge = Math.max(
    0,
    Math.floor((expires.getTime() - Date.now()) / 1000)
  );

  return `${fleetAccessTokenCookieName}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}; Expires=${expires.toUTCString()}${getSecureAttribute()}`;
};

export const serializeExpiredFleetAccessTokenCookies = () =>
  getCookieNames().map(
    (name) =>
      `${name}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${getSecureAttribute()}`
  );

export const setFleetAccessTokenCookie = (
  res: NextApiResponse,
  token: string,
  expirationDate?: string
) => {
  res.setHeader(
    'Set-Cookie',
    serializeFleetAccessTokenCookie(token, expirationDate)
  );
};

export const expireFleetAccessTokenCookies = (res: NextApiResponse) => {
  res.setHeader('Set-Cookie', serializeExpiredFleetAccessTokenCookies());
};

export const notifyFleetAuthExpired = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(fleetAuthExpiredEventName));
  }
};

export const getFleetAccessTokenFromCookieStore = (
  cookies: Partial<Record<string, string>>
) =>
  cookies[fleetAccessTokenCookieName] ??
  cookies[legacyFleetAccessTokenCookieName];
