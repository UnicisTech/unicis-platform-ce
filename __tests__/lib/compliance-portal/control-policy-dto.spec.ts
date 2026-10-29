/** @jest-environment node */
import { projectControlStatus } from '@/lib/compliance-portal/control-status';
import { projectPolicies } from '@/lib/compliance-portal/policies';
import { assertPortalView } from '@/lib/compliance-portal/dto';
import frameworks from '@/lib/csc/frameworks';

const gdprControls = frameworks.gdpr.controls.map((c) => c.id);
const team = (extra = {}) => ({
  csc_iso: ['gdpr', 'iso-2022'],
  csc_statuses_gdpr: {
    [gdprControls[0]]: 'well-defined',
    [gdprControls[1]]: 'not-performed',
    [gdprControls[2]]: 'not-applicable',
  },
  csc_statuses_iso_2022: {},
  ...extra,
});

describe('projectControlStatus', () => {
  it('maps statuses to marks and counts totals; missing status is NOT_OK', () => {
    const [gdpr] = projectControlStatus(team(), ['gdpr']);
    expect(gdpr.frameworkKey).toBe('gdpr');
    expect(gdpr.totals).toEqual({
      ok: 1,
      notOk: gdprControls.length - 2,
      notApplicable: 1,
    });
    expect(gdpr.controls[0].mark).toBe('OK');
    expect(gdpr.controls[1].mark).toBe('NOT_OK');
    expect(gdpr.controls[2].mark).toBe('NA');
  });

  it('shows control titles for every framework, including ISO', () => {
    const [gdpr] = projectControlStatus(team(), ['gdpr']);
    expect(gdpr.controls[0].title).toBeTruthy();
    const [iso] = projectControlStatus(
      { csc_iso: ['iso-2022'], csc_statuses_iso_2022: {} },
      ['iso-2022']
    );
    expect(iso.controls.length).toBeGreaterThan(0);
    expect(iso.controls.every((c) => !!c.title && !!c.ref)).toBe(true);
  });

  it('labels every control with its section so the page can group them', () => {
    const [gdpr] = projectControlStatus(team(), ['gdpr']);
    expect(gdpr.controls.every((c) => !!c.section)).toBe(true);
    const sections = new Set(gdpr.controls.map((c) => c.section));
    expect(sections.size).toBeGreaterThan(1);
    const [iso] = projectControlStatus(
      { csc_iso: ['iso-2022'], csc_statuses_iso_2022: {} },
      ['iso-2022']
    );
    expect(iso.controls.every((c) => !!c.section)).toBe(true);
  });

  it('never exposes unselected, inactive or unknown frameworks', () => {
    expect(projectControlStatus(team(), [])).toEqual([]);
    expect(projectControlStatus(team(), ['mvsp'])).toEqual([]); // not activated
    expect(projectControlStatus(team(), ['nope'])).toEqual([]);
    expect(
      projectControlStatus(team(), ['gdpr']).map((f) => f.frameworkKey)
    ).toEqual(['gdpr']);
  });

  it('does not leak raw statuses', () => {
    const json = JSON.stringify(projectControlStatus(team(), ['gdpr']));
    for (const raw of [
      'well-defined',
      'not-performed',
      'not-applicable',
      'planned',
    ]) {
      expect(json).not.toContain(raw);
    }
  });
});

describe('projectPolicies', () => {
  const doc = (over = {}) => ({
    id: 'p1',
    type: 'POLICY',
    status: 'PUBLISHED',
    classification: 'PUBLIC',
    revision: {
      title: 'Acceptable Use',
      versionNumber: 3,
      publishedAt: new Date('2026-05-01T00:00:00Z'),
    },
    ...over,
  });

  it('lists only Published + Public policies with a published revision', () => {
    const out = projectPolicies([
      doc(),
      doc({ id: 'draft', status: 'DRAFT' }),
      doc({ id: 'int', classification: 'INTERNAL' }),
      doc({ id: 'conf', classification: 'CONFIDENTIAL' }),
      doc({ id: 'rep', type: 'REPORT' }),
      doc({ id: 'norev', revision: null }),
      doc({ id: 'arch', status: 'ARCHIVED' }),
    ]);
    expect(out).toEqual([
      {
        id: 'p1',
        title: 'Acceptable Use',
        version: 'v3',
        publishedAt: '2026-05-01T00:00:00.000Z',
        classification: 'PUBLIC',
      },
    ]);
  });

  it('honours exclusions', () => {
    expect(projectPolicies([doc()], new Set(['p1']))).toEqual([]);
  });
});

describe('PortalView allowlist', () => {
  const base = { team: { name: 'T' }, generatedAt: new Date().toISOString() };

  it('fails on any non-allowlisted key at any depth', () => {
    expect(() => assertPortalView({ ...base, owner: 'x' })).toThrow();
    expect(() =>
      assertPortalView({ ...base, team: { name: 'T', id: 'secret' } })
    ).toThrow();
    expect(() =>
      assertPortalView({
        ...base,
        subprocessors: [
          {
            name: 'A',
            records: [{ purpose: 'p', securityMeasureTypes: [], notes: 'x' }],
          },
        ],
      })
    ).toThrow();
    expect(() =>
      assertPortalView({
        ...base,
        subprocessors: [
          {
            name: 'A',
            records: [],
            transfer: {
              outsideEeaOrAdequate: true,
              tiaCompleted: true,
              reasoning: 'x',
            },
          },
        ],
      })
    ).toThrow();
    expect(() =>
      assertPortalView({
        ...base,
        controlStatus: [
          {
            frameworkKey: 'gdpr',
            frameworkName: 'GDPR',
            totals: { ok: 0, notOk: 0, notApplicable: 0 },
            controls: [{ ref: 'a', mark: 'OK', status: 'planned' }],
          },
        ],
      })
    ).toThrow();
  });

  it('accepts a valid view', () => {
    expect(assertPortalView(base)).toEqual(base);
  });
});
