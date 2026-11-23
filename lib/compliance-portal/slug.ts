import { randomBytes } from 'crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'; // RFC 4648 base32, lowercase
export const PORTAL_SLUG_LENGTH = 12;
export const PORTAL_SLUG_PATTERN = /^[a-z2-7]{10,12}$/;

/** Crypto-random, URL-safe portal slug (60 bits). Never derived from the team name. */
export const generatePortalSlug = (length = PORTAL_SLUG_LENGTH) => {
  const bytes = randomBytes(length);
  let slug = '';
  for (let i = 0; i < length; i++) {
    slug += ALPHABET[bytes[i] % 32];
  }
  return slug;
};

export const isPortalSlug = (value: unknown): value is string =>
  typeof value === 'string' && PORTAL_SLUG_PATTERN.test(value);
