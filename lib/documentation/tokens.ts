import { randomBytes, timingSafeEqual } from 'crypto';
import { sha256Hex } from './hash';

/** 256 bits of randomness, URL-safe, carried in the path never in a query. */
export const generateSecureToken = () => randomBytes(32).toString('base64url');

export const hashToken = (token: string) => sha256Hex(token);

export const tokenMatchesHash = (token: string, expectedHash: string) => {
  const actual = Buffer.from(hashToken(token), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export const isPlausibleToken = (token: unknown): token is string =>
  typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token);
