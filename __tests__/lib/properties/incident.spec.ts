import {
  appendTaskAuditLogs,
  getIncidentAuditLogs,
  getIncidentReport,
  getTaskModules,
  hasIncidentReport,
  hasTaskModule,
  incidentReportSchema,
  incidentReportPatchSchema,
  incidentPatchRequestSchema,
  incidentWriteRequestSchema,
  isTaskModuleKey,
  parseTaskProperties,
  taskHasIncidentReport,
} from '@/lib/properties';
import {
  CLOSED_INCIDENT_STATUSES,
  incidentAttackTypes,
  incidentClassifications,
  incidentSeverities,
  incidentStatuses,
  OPEN_INCIDENT_STATUSES,
} from 'types/incident';
import { incidentAuditFields } from '@/lib/incident';
import { getIncidentToday, isOpenIncidentStatus } from '@/lib/incident/helpers';
import {
  incidentActorFixture,
  incidentReportFixture,
  incidentTaskFixture,
} from '../../helpers/incident';

const parseWrite = (overrides: Record<string, unknown> = {}) =>
  incidentWriteRequestSchema.safeParse({
    nextReport: { ...incidentReportFixture, ...overrides },
  });

describe('incident validation and property boundaries', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-30T23:59:59.000Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('accepts every specified enum value', () => {
    for (const [field, values] of [
      ['Status', incidentStatuses],
      ['Classification', incidentClassifications],
      ['AttackType', incidentAttackTypes],
      ['Severity', incidentSeverities],
    ] as const) {
      for (const value of values)
        expect(parseWrite({ [field]: value }).success).toBe(true);
    }
  });

  it.each(['Status', 'Classification', 'AttackType', 'Severity'])(
    'rejects missing, unknown and uppercase %s values',
    (field) => {
      for (const value of [undefined, '', 'unknown', 'HIGH', 1, null]) {
        expect(parseWrite({ [field]: value }).success).toBe(false);
      }
    }
  );

  it.each(['ReporterId', 'Description', 'Scope'])(
    'requires nonblank text for %s',
    (field) => {
      for (const value of [undefined, '', '   ', 1, null]) {
        expect(parseWrite({ [field]: value }).success).toBe(false);
      }
    }
  );

  it.each([
    ['AssetName', 200],
    ['Description', 2000],
    ['Scope', 2000],
    ['RootCause', 2000],
    ['CorrectiveActions', 2000],
    ['PreventiveActions', 2000],
    ['UnlawfulActDescription', 2000],
    ['CrossBorderImpactDetails', 2000],
  ])('enforces the %s length boundary', (field, limit) => {
    expect(parseWrite({ [field]: 'x'.repeat(limit) }).success).toBe(true);
    expect(parseWrite({ [field]: 'x'.repeat(limit + 1) }).success).toBe(false);
  });

  it('defaults only absent booleans and rejects coercion', () => {
    const result = parseWrite({
      SuspectedUnlawfulAct: undefined,
      CrossBorderImpact: undefined,
    });
    expect(result.success && result.data.nextReport).toMatchObject({
      SuspectedUnlawfulAct: false,
      CrossBorderImpact: false,
    });
    for (const field of ['SuspectedUnlawfulAct', 'CrossBorderImpact']) {
      for (const value of ['false', 'true', 0, 1, null]) {
        expect(parseWrite({ [field]: value }).success).toBe(false);
      }
    }
    expect(
      incidentReportSchema.safeParse({
        ...incidentReportFixture,
        CrossBorderImpact: undefined,
      }).success
    ).toBe(false);
  });

  it.each([
    ['SuspectedUnlawfulAct', 'UnlawfulActDescription'],
    ['CrossBorderImpact', 'CrossBorderImpactDetails'],
  ])('requires details only when %s is true', (flag, details) => {
    expect(parseWrite({ [flag]: true }).success).toBe(false);
    expect(parseWrite({ [flag]: true, [details]: '   ' }).success).toBe(false);
    expect(parseWrite({ [flag]: true, [details]: 'Details' }).success).toBe(
      true
    );
    const result = parseWrite({
      [flag]: false,
      [details]: ' Retained details ',
    });
    expect(result.success && result.data.nextReport).toHaveProperty(
      details,
      'Retained details'
    );
  });

  it.each([
    '',
    '2026-02-29',
    '2026-02-30',
    '2026-04-31',
    '2026-13-01',
    '2026-1-15',
    '2026-01-15T00:00:00Z',
    null,
  ])('rejects invalid detection date %s', (date) =>
    expect(parseWrite({ DateOfDetection: date }).success).toBe(false)
  );

  it('validates calendar dates, including leap days', () => {
    expect(parseWrite({ DateOfDetection: '2024-02-29' }).success).toBe(true);
    expect(parseWrite({ DateOfDetection: undefined }).success).toBe(false);
  });

  it('uses the UTC day boundary for future detection dates', () => {
    jest.setSystemTime(new Date('2026-10-31T00:15:00+03:00'));
    expect(getIncidentToday()).toBe('2026-10-30');
    expect(parseWrite({ DateOfDetection: '2026-10-30' }).success).toBe(true);
    expect(parseWrite({ DateOfDetection: '2026-10-31' }).success).toBe(false);
    jest.setSystemTime(new Date('2026-10-31T00:00:00Z'));
    expect(parseWrite({ DateOfDetection: '2026-10-31' }).success).toBe(true);
  });

  it('requires a valid handling date on or after detection, allowing a future handling date', () => {
    expect(parseWrite({ HandlingDate: '2026-01-14' }).success).toBe(false);
    expect(parseWrite({ HandlingDate: '2026-01-15' }).success).toBe(true);
    expect(parseWrite({ HandlingDate: '2027-01-15' }).success).toBe(true);
    expect(parseWrite({ HandlingDate: '2026-02-30' }).success).toBe(false);
  });

  it('normalizes whitespace and empty optional fields without persisting undefined', () => {
    const result = parseWrite({
      Description: ' Description ',
      RootCause: '  ',
      HandlingDate: '',
      AssetName: undefined,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nextReport.Description).toBe('Description');
    expect(result.data.nextReport).not.toHaveProperty('RootCause');
    expect(result.data.nextReport).not.toHaveProperty('HandlingDate');
    expect(result.data.nextReport).not.toHaveProperty('AssetName');
    expect(JSON.parse(JSON.stringify(result.data.nextReport))).toEqual(
      result.data.nextReport
    );
  });

  it('rejects client previous state, audit metadata and additional report fields', () => {
    for (const extra of [
      { prevReport: incidentReportFixture },
      { incident_audit_logs: [] },
      { actor: incidentActorFixture },
    ]) {
      expect(
        incidentWriteRequestSchema.safeParse({
          nextReport: incidentReportFixture,
          ...extra,
        }).success
      ).toBe(false);
    }
    expect(parseWrite({ UnexpectedField: 'value' }).success).toBe(false);
    for (const nextReport of [null, [], {}, 'report']) {
      expect(incidentWriteRequestSchema.safeParse({ nextReport }).success).toBe(
        false
      );
    }
  });

  it('keeps patches partial, preserving explicit clears and excluding undefined values', () => {
    expect(incidentReportPatchSchema.parse({})).toEqual({});
    expect(
      incidentReportPatchSchema.parse({
        AssetName: '  New asset  ',
        SuspectedUnlawfulAct: undefined,
      })
    ).toEqual({ AssetName: 'New asset' });
    expect(
      incidentReportPatchSchema.parse({
        AssetName: '  ',
        HandlingDate: '',
        CrossBorderImpact: false,
      })
    ).toEqual({ AssetName: '', HandlingDate: '', CrossBorderImpact: false });
    // Cross-field rules require the current DB report and are checked after merge.
    expect(
      incidentReportPatchSchema.safeParse({ CrossBorderImpact: true }).success
    ).toBe(true);
  });

  it.each([
    { changes: null },
    { changes: [] },
    { changes: { Status: 'unknown' } },
    { changes: { Description: '' } },
    { changes: { AssetName: null } },
    { changes: { incident_audit_logs: [] } },
    { changes: {}, prevReport: incidentReportFixture },
  ])('rejects invalid or forged partial request %j', (input) => {
    expect(incidentPatchRequestSchema.safeParse(input).success).toBe(false);
  });

  it('reads stored reports without time-dependent or membership-dependent validation', () => {
    const report = {
      ...incidentReportFixture,
      DateOfDetection: '2027-01-15',
      ReporterId: 'former-member',
    };
    expect(getIncidentReport({ incident_report: report })).toEqual(report);
    expect(parseWrite(report).success).toBe(false);
  });

  it('registers valid incidents in all module selectors and task guards', () => {
    const properties = { incident_report: incidentReportFixture };
    expect(isTaskModuleKey('incident_report')).toBe(true);
    expect(hasIncidentReport(properties)).toBe(true);
    expect(hasTaskModule(properties, 'incident_report')).toBe(true);
    expect(getTaskModules(properties)).toEqual(['incident_report']);
    expect(taskHasIncidentReport({ ...incidentTaskFixture, properties })).toBe(
      true
    );
    expect(
      new Set([...OPEN_INCIDENT_STATUSES, ...CLOSED_INCIDENT_STATUSES])
    ).toEqual(new Set(incidentStatuses));
    expect(incidentStatuses.filter(isOpenIncidentStatus)).toEqual(
      OPEN_INCIDENT_STATUSES
    );
    expect(incidentAuditFields).toHaveLength(17);
  });

  it.each([undefined, null, [], {}, { Status: 'active' }])(
    'omits malformed or absent reports from typed reads: %p',
    (value) => {
      const parsed = parseTaskProperties({
        custom: { preserved: true },
        incident_report: value,
      });
      expect(parsed.properties.custom).toEqual({ preserved: true });
      expect(getIncidentReport(parsed.properties)).toBeUndefined();
      expect(hasTaskModule(parsed.properties, 'incident_report')).toBe(false);
      expect(getTaskModules(parsed.properties)).toEqual([]);
      if (value !== undefined) expect(parsed.issues.length).toBeGreaterThan(0);
    }
  );

  it('round-trips audit entries and preserves unknown properties', () => {
    const log = {
      actor: incidentActorFixture,
      event: 'updated',
      date: Date.now(),
      diff: {
        field: 'CrossBorderImpact',
        prevValue: 'false',
        nextValue: 'true',
      },
    };
    const properties = appendTaskAuditLogs(
      { future_module: { preserved: true } },
      'incident_audit_logs',
      [log]
    );
    expect(getIncidentAuditLogs(properties)).toEqual([log]);
    expect(properties).toHaveProperty('future_module', { preserved: true });
    expect(getIncidentAuditLogs({})).toEqual([]);
    expect(
      getIncidentAuditLogs({ incident_audit_logs: [log, { invalid: true }] })
    ).toEqual([log]);
  });
});
