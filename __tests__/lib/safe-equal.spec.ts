/** @jest-environment node */
import { headerMatchesSecret, safeEqual } from '@/lib/safe-equal';

describe('safeEqual', () => {
  it('matches identical values', () => {
    expect(safeEqual('s3cret-value', 's3cret-value')).toBe(true);
  });

  it('rejects different values, including different lengths', () => {
    expect(safeEqual('s3cret-value', 's3cret-valuf')).toBe(false);
    expect(safeEqual('short', 'a-much-longer-secret')).toBe(false);
  });

  it('never matches when the expected secret is unset or empty', () => {
    expect(safeEqual('', undefined)).toBe(false);
    expect(safeEqual('', '')).toBe(false);
    expect(safeEqual('anything', undefined)).toBe(false);
  });
});

describe('headerMatchesSecret', () => {
  it('accepts only a single matching header value', () => {
    expect(headerMatchesSecret('s3cret', 's3cret')).toBe(true);
    expect(headerMatchesSecret('wrong', 's3cret')).toBe(false);
    expect(headerMatchesSecret(undefined, 's3cret')).toBe(false);
    expect(headerMatchesSecret(['s3cret'], 's3cret')).toBe(false);
  });
});
