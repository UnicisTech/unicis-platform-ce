/** @jest-environment node */
import { projectSubprocessors } from '@/lib/compliance-portal/subprocessors';
import { assertPortalView } from '@/lib/compliance-portal/dto';

type Rec = {
  recipientType?: string;
  recipientdetails?: string;
  datatransfer?: boolean;
  recipient?: string;
  country?: string;
  guarantee?: string[];
  purpose?: string;
  toms?: string[];
  tia?: boolean;
  secret?: boolean;
};

const task = (id: number, r: Rec) => ({
  id,
  taskNumber: id,
  properties: {
    rpa_procedure: [
      {
        reviewDate: '2026-01-01',
        controller: 'SECRET CONTROLLER',
        dpo: 'SECRET DPO',
      },
      {
        purpose: r.purpose,
        category: ['SECRET CATEGORY'],
        datasubject: ['SECRET SUBJECT'],
        retentionperiod: 'SECRET RETENTION',
        specialcategory: [],
        commentsretention: 'SECRET NOTE',
      },
      {
        recipientType: r.recipientType ?? 'processors',
        recipientdetails: r.recipientdetails,
      },
      {
        datatransfer: r.datatransfer ?? false,
        recipient: r.recipient ?? '',
        country: r.country ?? '',
        guarantee: r.guarantee ?? [],
      },
      { toms: r.toms ?? [] },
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
    ...(r.tia ? { tia_procedure: [{ secretReason: 'SECRET TIA' }] } : {}),
  },
});

describe('projectSubprocessors', () => {
  it('lists only processors and resolves name/country by transfer flag', () => {
    const { subprocessors } = projectSubprocessors([
      task(1, {
        recipientdetails: 'Local Hosting',
        purpose: 'Hosting',
        toms: ['dataencryption'],
      }),
      task(2, {
        datatransfer: true,
        recipient: 'US Cloud Inc',
        country: 'united states',
        guarantee: ['scc'],
        purpose: 'Storage',
      }),
      task(3, { recipientType: 'internaldepartment', recipientdetails: 'HR' }),
      task(4, {
        recipientType: 'thirdcountry',
        datatransfer: true,
        recipient: 'Elsewhere',
        country: 'india',
      }),
    ]);
    expect(subprocessors.map((s) => s.name)).toEqual([
      'Local Hosting',
      'US Cloud Inc',
    ]);
    const local = subprocessors[0];
    expect(local.country).toBeUndefined();
    expect(local.transfer).toBeUndefined();
    expect(local.records).toEqual([
      { purpose: 'Hosting', securityMeasureTypes: ['dataencryption'] },
    ]);
    const us = subprocessors[1];
    expect(us.country).toBe('united states');
    expect(us.transfer).toEqual({
      outsideEeaOrAdequate: true,
      safeguard: 'SCC',
      tiaCompleted: false,
    });
  });

  it('joins TIA on the same task and exposes only a boolean', () => {
    const { subprocessors } = projectSubprocessors([
      task(1, {
        datatransfer: true,
        recipient: 'Acme',
        country: 'india',
        guarantee: ['scc'],
        tia: true,
      }),
    ]);
    expect(subprocessors[0].transfer?.tiaCompleted).toBe(true);
    expect(JSON.stringify(subprocessors)).not.toContain('SECRET TIA');
  });

  it('groups records across tasks and variants of the name', () => {
    const { subprocessors } = projectSubprocessors([
      task(1, { recipientdetails: 'Acme', purpose: 'A' }),
      task(2, { recipientdetails: 'ACME GmbH', purpose: 'B' }),
    ]);
    expect(subprocessors).toHaveLength(1);
    expect(subprocessors[0].records.map((r) => r.purpose)).toEqual(['A', 'B']);
  });

  it('reports records without a resolvable name as incomplete and hides them', () => {
    const { subprocessors, incomplete } = projectSubprocessors([
      task(7, { recipientdetails: '   ' }),
      task(8, { datatransfer: true, recipient: '', country: 'india' }),
    ]);
    expect(subprocessors).toEqual([]);
    expect(incomplete.map((i) => i.taskId)).toEqual(['7', '8']);
  });

  it('honours exclusions by task id and by processor key', () => {
    const tasks = [
      task(1, { recipientdetails: 'Keep' }),
      task(2, { recipientdetails: 'Hide Me Inc' }),
      task(3, { recipientdetails: 'Other', purpose: 'only record' }),
    ];
    expect(
      projectSubprocessors(tasks, new Set(['hide me', '3'])).subprocessors.map(
        (s) => s.name
      )
    ).toEqual(['Keep']);
  });

  it('never leaks internal RoPA fields and passes the strict DTO schema', () => {
    const { subprocessors } = projectSubprocessors([
      task(1, {
        datatransfer: true,
        recipient: 'Acme',
        country: 'india',
        purpose: 'p',
        toms: ['databackup'],
        tia: true,
      }),
    ]);
    const json = JSON.stringify(subprocessors);
    expect(json).not.toMatch(/SECRET/);
    expect(() =>
      assertPortalView({
        team: { name: 'T' },
        generatedAt: new Date().toISOString(),
        subprocessors,
      })
    ).not.toThrow();
  });

  it('ignores tasks without RoPA data', () => {
    expect(
      projectSubprocessors([{ id: 1, properties: {} }]).subprocessors
    ).toEqual([]);
  });
});
