import { diffRevisionData, diffText } from '@/lib/documentation/diff';
import { baseSlug, nextAvailableSlug } from '@/lib/documentation/slug';
import {
  csvCell,
  parseCsv,
  parseRosterCsv,
  ROSTER_CSV_TEMPLATE,
  toCsv,
} from '@/lib/documentation/csv';
import {
  addMonthsUtc,
  isReviewOverdue,
  nextReviewDate,
} from '@/lib/documentation/review-cycle';

describe('diff (spec 5.5)', () => {
  it('reports additions and removals per line', () => {
    const d = diffText('a\nb\nc', 'a\nB\nc\nd');
    expect(d.changed).toBe(true);
    expect(d.additions).toBe(2);
    expect(d.removals).toBe(1);
    expect(d.lines.filter((l) => l.op === 'equal').map((l) => l.text)).toEqual([
      'a',
      'c',
    ]);
  });

  it('adds word level detail to replaced lines', () => {
    const d = diffText('The quick brown fox', 'The quick red fox');
    const removed = d.lines.find((l) => l.op === 'remove');
    const added = d.lines.find((l) => l.op === 'add');
    expect(
      removed?.words?.some((w) => w.op === 'remove' && w.text.includes('brown'))
    ).toBe(true);
    expect(
      added?.words?.some((w) => w.op === 'add' && w.text.includes('red'))
    ).toBe(true);
  });

  it('is unchanged for identical text and diffs title and content separately', () => {
    expect(diffText('x', 'x').changed).toBe(false);
    const r = diffRevisionData(
      { title: 'A', content: 'x' },
      { title: 'B', content: 'x' }
    );
    expect(r.title.changed).toBe(true);
    expect(r.content.changed).toBe(false);
    expect(r.changed).toBe(true);
  });
});

describe('slugs (spec 4.2)', () => {
  it('generates readable slugs and suffixes collisions', () => {
    expect(baseSlug('Information Security Policy!')).toBe(
      'information-security-policy'
    );
    expect(baseSlug('!!!')).toBe('document');
    expect(nextAvailableSlug('Policy', [])).toBe('policy');
    expect(nextAvailableSlug('Policy', ['policy'])).toBe('policy-2');
    expect(
      nextAvailableSlug('Policy', ['policy', 'policy-2', 'policy-3'])
    ).toBe('policy-4');
  });
});

describe('roster CSV (spec 7.3)', () => {
  it('provides a name,email template', () => {
    expect(ROSTER_CSV_TEMPLATE.split('\n')[0]).toBe('name,email');
  });

  it('parses quoted fields, CRLF and a BOM', () => {
    expect(parseCsv('﻿name,email\r\n"Doe, Jane",jane@example.com\r\n')).toEqual(
      [
        ['name', 'email'],
        ['Doe, Jane', 'jane@example.com'],
      ]
    );
  });

  it('reports invalid, duplicate, existing and nameless rows', () => {
    const result = parseRosterCsv(
      'name,email\nA,a@example.com\nB,not-an-email\nA again,A@example.com\nC,c@example.com\n,d@example.com\nE,e@example.com',
      ['e@example.com']
    );
    expect(result.headerOk).toBe(true);
    expect(result.valid.map((r) => r.email)).toEqual([
      'a@example.com',
      'c@example.com',
    ]);
    expect(result.invalid.map((r) => [r.line, r.error])).toEqual([
      [3, 'INVALID_EMAIL'],
      [4, 'DUPLICATE'],
      [6, 'MISSING_NAME'],
      [7, 'EXISTING'],
    ]);
  });

  it('accepts a single email column and email,name order', () => {
    const r = parseRosterCsv(
      'dev+1@unicis.tech\ndev+2@unicis.tech\nb@example.com,Bea'
    );
    expect(r.invalid).toEqual([]);
    expect(r.valid.map((x) => [x.name, x.email])).toEqual([
      ['dev+1', 'dev+1@unicis.tech'],
      ['dev+2', 'dev+2@unicis.tech'],
      ['Bea', 'b@example.com'],
    ]);
  });

  it('neutralises spreadsheet formula injection in exports', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('plain')).toBe('plain');
    expect(toCsv(['a'], [['x,y']])).toBe('a\n"x,y"\n');
  });
});

describe('review cycles (spec 5.4)', () => {
  it('adds calendar months and clamps the day', () => {
    expect(
      addMonthsUtc(new Date('2026-01-31T00:00:00Z'), 1)
        .toISOString()
        .slice(0, 10)
    ).toBe('2026-02-28');
    expect(
      nextReviewDate(new Date('2026-10-28T00:00:00Z'), 'quarterly')
        .toISOString()
        .slice(0, 10)
    ).toBe('2027-01-28');
    expect(
      nextReviewDate(new Date('2026-10-28T00:00:00Z'), 'biannual')
        .toISOString()
        .slice(0, 10)
    ).toBe('2027-04-28');
    expect(
      nextReviewDate(new Date('2026-10-28T00:00:00Z'), 'annual')
        .toISOString()
        .slice(0, 10)
    ).toBe('2027-10-28');
  });

  it('flags overdue reviews', () => {
    const now = new Date('2026-10-28T00:00:00Z');
    expect(isReviewOverdue(new Date('2026-10-27T00:00:00Z'), now)).toBe(true);
    expect(isReviewOverdue(new Date('2026-10-29T00:00:00Z'), now)).toBe(false);
    expect(isReviewOverdue(null, now)).toBe(false);
  });
});
