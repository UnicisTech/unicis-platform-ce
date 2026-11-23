import { computeContentHash, sha256Hex } from '@/lib/documentation/hash';
import {
  generateSecureToken,
  hashToken,
  isPlausibleToken,
  tokenMatchesHash,
} from '@/lib/documentation/tokens';

describe('content hash (spec 4.2)', () => {
  it('is a SHA-256 hex digest', () => {
    expect(computeContentHash({ title: 'T', content: 'C' })).toMatch(
      /^[0-9a-f]{64}$/
    );
  });

  it('is deterministic and independent of attachment order', () => {
    const a = computeContentHash({
      title: 'Policy',
      content: 'Body',
      attachmentHashes: ['b', 'a'],
    });
    const b = computeContentHash({
      title: 'Policy',
      content: 'Body',
      attachmentHashes: ['a', 'b'],
    });
    expect(a).toBe(b);
  });

  it('changes with title, content and attachments', () => {
    const base = computeContentHash({ title: 'T', content: 'C' });
    expect(computeContentHash({ title: 'T2', content: 'C' })).not.toBe(base);
    expect(computeContentHash({ title: 'T', content: 'C2' })).not.toBe(base);
    expect(
      computeContentHash({ title: 'T', content: 'C', attachmentHashes: ['x'] })
    ).not.toBe(base);
  });

  it('does not collide when text moves between fields', () => {
    expect(computeContentHash({ title: 'ab', content: 'c' })).not.toBe(
      computeContentHash({ title: 'a', content: 'bc' })
    );
  });

  it('sha256Hex matches a known vector', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });
});

describe('tokens (spec 7.5)', () => {
  it('carries at least 128 bits of randomness and is URL safe', () => {
    const token = generateSecureToken();
    expect(Buffer.from(token, 'base64url').length).toBeGreaterThanOrEqual(16);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(generateSecureToken()).not.toBe(token);
  });

  it('stores only a hash and compares it in constant time', () => {
    const token = generateSecureToken();
    const hash = hashToken(token);
    expect(hash).not.toContain(token);
    expect(tokenMatchesHash(token, hash)).toBe(true);
    expect(tokenMatchesHash(`${token}x`, hash)).toBe(false);
    expect(tokenMatchesHash(token, 'not-hex')).toBe(false);
  });

  it('rejects implausible tokens before any lookup', () => {
    expect(isPlausibleToken(generateSecureToken())).toBe(true);
    expect(isPlausibleToken('short')).toBe(false);
    expect(isPlausibleToken('a'.repeat(40) + '?x=1')).toBe(false);
    expect(isPlausibleToken(undefined)).toBe(false);
  });
});
