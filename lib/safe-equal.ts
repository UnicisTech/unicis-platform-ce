import { createHash, timingSafeEqual } from 'crypto';

/**
 * Constant-time string comparison for secrets and tokens. Both values are
 * hashed first so the comparison time does not depend on where they differ or
 * on their lengths. An unset expected value never matches.
 */
export const safeEqual = (
  provided: string,
  expected: string | undefined
): boolean => {
  if (!expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
};

/** Compares a request header value (string, string[] or missing) to a secret. */
export const headerMatchesSecret = (
  header: string | string[] | undefined,
  expected: string | undefined
): boolean =>
  Array.isArray(header) ? false : safeEqual(header ?? '', expected);
