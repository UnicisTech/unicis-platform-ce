/** @jest-environment node */
import { generatePortalSlug, isPortalSlug } from '@/lib/compliance-portal/slug';
import { mapCscStatusToMark } from '@/lib/compliance-portal/status';
import { CSC_STATUSES } from '@/lib/csc/csc-statuses';
import {
  isOutsideEeaOrAdequate,
  hasAdequacyDecision,
  isEeaCountry,
} from '@/lib/compliance-portal/countries';
import { processorKey } from '@/lib/compliance-portal/normalize';

describe('portal slug', () => {
  it('is 12 lowercase base32 chars and unique', () => {
    const slugs = new Set(
      Array.from({ length: 500 }, () => generatePortalSlug())
    );
    expect(slugs.size).toBe(500);
    for (const s of slugs) {
      expect(s).toMatch(/^[a-z2-7]{12}$/);
      expect(isPortalSlug(s)).toBe(true);
    }
  });

  it('rejects guessable or malformed values', () => {
    for (const v of [
      'acme',
      'ACMEACMEACME',
      '../etc/passwd',
      'a'.repeat(30),
      '',
      undefined,
      12,
    ]) {
      expect(isPortalSlug(v)).toBe(false);
    }
  });
});

describe('CSC status to public mark', () => {
  it('matches the specified table for all 8 statuses', () => {
    const expected = {
      unknown: 'NOT_OK',
      'not-performed': 'NOT_OK',
      'not-applicable': 'NA',
      'performed-informally': 'OK',
      planned: 'OK',
      'well-defined': 'OK',
      'quantitatively-controlled': 'OK',
      'continuously-improving': 'OK',
    };
    expect(CSC_STATUSES.length).toBe(8);
    for (const status of CSC_STATUSES) {
      expect(mapCscStatusToMark(status)).toBe(expected[status]);
    }
  });

  it('throws on an unmapped status instead of guessing', () => {
    expect(() => mapCscStatusToMark('made-up' as never)).toThrow();
  });
});

describe('transfer geography', () => {
  it('treats EEA and adequacy countries as not restricted', () => {
    expect(isEeaCountry('Germany')).toBe(true);
    expect(hasAdequacyDecision('switzerland')).toBe(true);
    expect(isOutsideEeaOrAdequate('germany')).toBe(false);
    expect(isOutsideEeaOrAdequate('united kingdom')).toBe(false);
    expect(isOutsideEeaOrAdequate('india')).toBe(true);
    expect(isOutsideEeaOrAdequate('united states')).toBe(true);
  });
});

describe('processor name normalization', () => {
  it('groups case, whitespace and legal-form variants', () => {
    const key = processorKey('Acme');
    for (const v of ['ACME', ' acme ', 'Acme Inc.', 'Acme GmbH', 'acme, LLC']) {
      expect(processorKey(v)).toBe(key);
    }
    expect(processorKey('Acme Cloud')).not.toBe(key);
  });
});
