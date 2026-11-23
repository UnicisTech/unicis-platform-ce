/** @jest-environment node */
import { applyAssurance } from '@/lib/compliance-portal/assurance';
import { projectPrivacy } from '@/lib/compliance-portal/privacy';
import { projectPolicies } from '@/lib/compliance-portal/policies';
import type { PortalFrameworkStatus } from '@/lib/compliance-portal/dto';

const fw = (key: string): PortalFrameworkStatus => ({
  frameworkKey: key,
  frameworkName: key,
  totals: { ok: 0, notOk: 0, notApplicable: 0 },
  controls: [],
});

describe('applyAssurance', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  it('defaults to self-assessed without an entry', () => {
    const [f] = applyAssurance([fw('gdpr')], [], now);
    expect(f.assurance).toEqual({ status: 'SELF_ASSESSED', expired: false });
  });

  it('flags certified and audited entries past their validity as expired', () => {
    const rows = (status: 'CERTIFIED' | 'AUDITED', validUntil: Date) => [
      {
        frameworkKey: 'iso-2022',
        status,
        body: 'TÜV',
        scope: null,
        validUntil,
      },
    ];
    const past = new Date('2026-05-31T00:00:00Z');
    const future = new Date('2026-07-01T00:00:00Z');
    expect(
      applyAssurance([fw('iso-2022')], rows('CERTIFIED', past), now)[0]
        .assurance?.expired
    ).toBe(true);
    expect(
      applyAssurance([fw('iso-2022')], rows('AUDITED', past), now)[0].assurance
        ?.expired
    ).toBe(true);
    expect(
      applyAssurance([fw('iso-2022')], rows('CERTIFIED', future), now)[0]
        .assurance?.expired
    ).toBe(false);
  });

  it('never marks self-assessed or in-progress entries as expired', () => {
    const [f] = applyAssurance(
      [fw('gdpr')],
      [
        {
          frameworkKey: 'gdpr',
          status: 'IN_PROGRESS',
          body: null,
          scope: ' Cloud service ',
          validUntil: new Date('2020-01-01T00:00:00Z'),
        },
      ],
      now
    );
    expect(f.assurance?.expired).toBe(false);
    expect(f.assurance?.scope).toBe('Cloud service');
  });
});

describe('projectPrivacy', () => {
  const task = (step: object) => ({
    id: 1,
    properties: {
      rpa_procedure: [
        { reviewDate: '', controller: 'SECRET-CONTROLLER', dpo: 'SECRET-DPO' },
        step,
        { recipientType: 'processors' },
        { datatransfer: false, recipient: '', country: '', guarantee: [] },
        { toms: [] },
        {
          involveProfiling: '',
          useAutomated: '',
          involveSurveillance: '',
          processedSpecialCategories: '',
          isBigData: '',
          dataSetsCombined: '',
          multipleControllers: '',
          imbalanceInRelationship: '',
          innovativeTechnologyUsed: '',
          transferredOutside: '',
          rightsRestricted: '',
          piaNeeded: '',
        },
      ],
    },
  });

  it('aggregates and deduplicates categories, subjects, special categories and retention', () => {
    const out = projectPrivacy([
      task({
        category: ['master', 'images'],
        datasubject: ['employees'],
        retentionperiod: ' 6 years ',
        specialcategory: ['biometric'],
        purpose: 'SECRET-PURPOSE',
      }),
      task({
        category: ['master'],
        datasubject: ['employees', 'customers'],
        retentionperiod: '6 years',
        specialcategory: ['none'],
      }),
    ]);
    expect(out).toEqual({
      dataCategories: ['images', 'master'],
      dataSubjects: ['customers', 'employees'],
      specialCategories: ['biometric'],
      retention: ['6 years'],
    });
  });

  it('ignores malformed keys and never carries controller, DPO or purpose', () => {
    const out = projectPrivacy([
      task({
        category: ['ok', '<script>', 'x'.repeat(80)],
        datasubject: [],
        retentionperiod: '',
        specialcategory: [],
      }),
    ]);
    expect(out.dataCategories).toEqual(['ok']);
    expect(JSON.stringify(out)).not.toMatch(/SECRET/);
  });
});

describe('projectPolicies review handling', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  const doc = (over: object) => ({
    id: 'p1',
    type: 'POLICY',
    status: 'PUBLISHED',
    classification: 'PUBLIC',
    revision: {
      title: 'AUP',
      versionNumber: 1,
      publishedAt: new Date('2026-01-01T00:00:00Z'),
    },
    ...over,
  });

  it('leaves out a policy whose scheduled review is overdue', () => {
    expect(
      projectPolicies(
        [doc({ reviewDate: new Date('2026-05-01T00:00:00Z') })],
        new Set(),
        now
      )
    ).toEqual([]);
  });

  it('carries last and next review dates', () => {
    const [p] = projectPolicies(
      [
        doc({
          reviewDate: new Date('2026-12-01T00:00:00Z'),
          lastReviewedAt: new Date('2026-03-01T00:00:00Z'),
        }),
      ],
      new Set(),
      now
    );
    expect(p.lastReviewed).toBe('2026-03-01T00:00:00.000Z');
    expect(p.nextReview).toBe('2026-12-01T00:00:00.000Z');
  });
});
