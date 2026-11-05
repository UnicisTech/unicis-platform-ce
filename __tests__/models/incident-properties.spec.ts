jest.mock('lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    task: { findFirst: jest.fn(), update: jest.fn() },
    teamMember: { findFirst: jest.fn() },
  },
}));

import { prisma } from 'lib/prisma';
import { z } from 'zod';
import type { IncidentReportInterface } from 'types';
import {
  deleteIncidentReport,
  getDiff,
  IncidentReporterError,
  createIncidentReport,
  updateIncidentReport,
} from 'models/incident';
import { getIncidentAuditLogs, getIncidentReport } from '@/lib/properties';
import {
  incidentActorFixture as user,
  incidentReportFixture as report,
} from '../helpers/incident';

const taskMock = prisma.task as unknown as {
  findFirst: jest.Mock;
  update: jest.Mock;
};
const reporterMock = prisma.teamMember.findFirst as jest.Mock;
const transactionMock = prisma.$transaction as jest.Mock;
const save = (nextReport = report) =>
  createIncidentReport({ user, slug: 'team', taskNumber: 7, nextReport });
const patch = (changes: Partial<IncidentReportInterface> = {}) =>
  updateIncidentReport({ user, slug: 'team', taskNumber: 7, changes });
const remove = () =>
  deleteIncidentReport({ user, slug: 'team', taskNumber: 7 });

describe('incident properties transactions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    transactionMock.mockImplementation(async (operation) => operation(prisma));
    reporterMock.mockResolvedValue({ id: 'membership-1' });
    taskMock.findFirst.mockResolvedValue({ id: 1, properties: {} });
    taskMock.update.mockImplementation(async ({ data }) => ({
      id: 1,
      properties: data.properties,
    }));
  });

  it('atomically creates the report and audit entry without changing other properties', async () => {
    const properties = Object.freeze({
      custom: { preserved: true },
      rm_risk: ['untouched'],
      task_audit_logs: ['untouched'],
    });
    taskMock.findFirst.mockResolvedValue({ id: 1, properties });
    const result = await save();
    expect(transactionMock).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(taskMock.findFirst).toHaveBeenCalledWith({
      where: { taskNumber: 7, team: { slug: 'team' } },
      select: { id: true, properties: true },
    });
    expect(reporterMock).toHaveBeenCalledWith({
      where: { userId: report.ReporterId, team: { slug: 'team' } },
      select: { id: true },
    });
    expect(taskMock.update).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      event: 'created',
      task: {
        properties: {
          ...properties,
          incident_report: report,
          incident_audit_logs: [
            {
              actor: user,
              event: 'created',
              diff: null,
              date: expect.any(Number),
            },
          ],
        },
      },
    });
    expect(properties).not.toHaveProperty('incident_report');
  });

  it('uses the transaction client for reporter membership checks', async () => {
    const tx = {
      task: taskMock,
      teamMember: {
        findFirst: jest.fn().mockResolvedValue({ id: 'membership' }),
      },
    };
    transactionMock.mockImplementation(async (operation) => operation(tx));
    await save();
    expect(tx.teamMember.findFirst).toHaveBeenCalled();
    expect(reporterMock).not.toHaveBeenCalled();
  });

  it('rejects unknown/foreign-team reporters before writing', async () => {
    reporterMock.mockResolvedValue(null);
    await expect(save()).rejects.toBeInstanceOf(IncidentReporterError);
    expect(taskMock.update).not.toHaveBeenCalled();
  });

  it('returns null without a membership query or write when the team-scoped task is missing', async () => {
    taskMock.findFirst.mockResolvedValue(null);
    await expect(save()).resolves.toBeNull();
    await expect(patch()).resolves.toBeNull();
    await expect(remove()).resolves.toBeNull();
    expect(reporterMock).not.toHaveBeenCalled();
    expect(taskMock.update).not.toHaveBeenCalled();
  });

  it('creates field diffs from stored state, including false booleans and cleared optional fields', async () => {
    const previous = {
      ...report,
      RootCause: 'Known cause',
      SuspectedUnlawfulAct: true,
      UnlawfulActDescription: 'Investigation',
    };
    const properties = Object.freeze({
      incident_report: previous,
      incident_audit_logs: [{ legacy: true }],
      custom: 'preserved',
    });
    taskMock.findFirst.mockResolvedValue({ id: 1, properties });
    const result = await patch({
      Severity: 'critical',
      RootCause: '',
      SuspectedUnlawfulAct: false,
    });
    expect(
      getIncidentReport(result?.task.properties)?.UnlawfulActDescription
    ).toBe('Investigation');
    const nextProperties = result?.task.properties;
    expect(result?.event).toBe('updated');
    expect(taskMock.update).toHaveBeenCalledTimes(1);
    expect(getIncidentAuditLogs(nextProperties)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          diff: { field: 'Severity', prevValue: 'high', nextValue: 'critical' },
        }),
        expect.objectContaining({
          diff: { field: 'RootCause', prevValue: 'Known cause', nextValue: '' },
        }),
        expect.objectContaining({
          diff: {
            field: 'SuspectedUnlawfulAct',
            prevValue: 'true',
            nextValue: 'false',
          },
        }),
      ])
    );
    expect(nextProperties).toHaveProperty('incident_audit_logs.0', {
      legacy: true,
    });
    expect(nextProperties).toHaveProperty('custom', 'preserved');
    expect(properties.incident_report).toEqual(previous);
    expect(
      getDiff(report, {
        ...report,
        CrossBorderImpact: true,
        CrossBorderImpactDetails: 'Two jurisdictions',
      })
    ).toContainEqual({
      field: 'CrossBorderImpact',
      prevValue: 'false',
      nextValue: 'true',
    });
  });

  it('adds no audit or analytics event for an unchanged report', async () => {
    const logs = [{ legacy: true }];
    taskMock.findFirst.mockResolvedValue({
      id: 1,
      properties: { incident_report: report, incident_audit_logs: logs },
    });
    const result = await patch();
    expect(result?.event).toBeNull();
    expect(result?.task.properties).toHaveProperty('incident_audit_logs', logs);
    expect(getDiff(report, report)).toEqual([]);
  });

  it('deletes only the report and keeps history, unrelated data, and historical reporter references', async () => {
    taskMock.findFirst.mockResolvedValue({
      id: 1,
      properties: {
        incident_report: { ...report, ReporterId: 'former-member' },
        incident_audit_logs: [{ legacy: true }],
        attachments_metadata: { preserved: true },
      },
    });
    const result = await remove();
    expect(result?.properties).not.toHaveProperty('incident_report');
    expect(result?.properties).toHaveProperty('attachments_metadata', {
      preserved: true,
    });
    expect(result?.properties).toHaveProperty('incident_audit_logs.0', {
      legacy: true,
    });
    expect(getIncidentAuditLogs(result?.properties)).toEqual([
      expect.objectContaining({ event: 'deleted', actor: user, diff: null }),
    ]);
    expect(taskMock.update).toHaveBeenCalledTimes(1);
    expect(reporterMock).not.toHaveBeenCalled();
  });

  it('repeated deletion adds no log and recreation retains previous history', async () => {
    let properties: unknown = {};
    taskMock.findFirst.mockImplementation(async () => ({ id: 1, properties }));
    taskMock.update.mockImplementation(async ({ data }) => {
      properties = data.properties;
      return { id: 1, properties };
    });
    await save();
    await remove();
    await remove();
    await save();
    expect(getIncidentAuditLogs(properties).map(({ event }) => event)).toEqual([
      'created',
      'deleted',
      'created',
    ]);
    expect(getIncidentReport(properties)).toEqual(report);
  });

  it('rebuilds properties, audit diffs and analytics classification after a concurrent write conflict', async () => {
    taskMock.findFirst
      .mockResolvedValueOnce({ id: 1, properties: { incident_report: report } })
      .mockResolvedValueOnce({
        id: 1,
        properties: {
          incident_report: {
            ...report,
            Severity: 'low',
            AssetName: 'Concurrent asset',
          },
          concurrent_module: { preserved: true },
          incident_audit_logs: [{ legacy: true }],
        },
      });
    let attempt = 0;
    transactionMock.mockImplementation(async (operation) => {
      const result = await operation(prisma);
      if (++attempt === 1) throw { code: 'P2034' };
      return result;
    });
    const result = await patch({ AssetName: 'New asset' });
    expect(getIncidentReport(result?.task.properties)?.Severity).toBe('low');
    expect(transactionMock).toHaveBeenCalledTimes(2);
    expect(reporterMock).toHaveBeenCalledTimes(2);
    expect(result?.event).toBe('updated');
    expect(result?.task.properties).toHaveProperty('concurrent_module', {
      preserved: true,
    });
    expect(getIncidentAuditLogs(result?.task.properties)).toEqual([
      expect.objectContaining({
        event: 'updated',
        diff: {
          field: 'AssetName',
          prevValue: 'Concurrent asset',
          nextValue: 'New asset',
        },
      }),
    ]);
  });

  it('refuses duplicate creation and never implicitly creates on update', async () => {
    taskMock.findFirst.mockResolvedValue({
      id: 1,
      properties: { incident_report: report },
    });
    await expect(save()).rejects.toMatchObject({ status: 409 });
    taskMock.findFirst.mockResolvedValue({ id: 1, properties: {} });
    await expect(patch({ AssetName: 'New asset' })).rejects.toMatchObject({
      status: 404,
    });
    expect(taskMock.update).not.toHaveBeenCalled();
    expect(reporterMock).not.toHaveBeenCalled();
  });

  it('preserves omitted fields and true flags while changing only the asset', async () => {
    const previous = {
      ...report,
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two countries',
      HandlingDate: '2026-02-01',
    };
    taskMock.findFirst.mockResolvedValue({
      id: 1,
      properties: { incident_report: previous },
    });
    const result = await patch({ AssetName: '  New asset  ' });
    expect(getIncidentReport(result?.task.properties)).toEqual({
      ...previous,
      AssetName: 'New asset',
    });
    expect(getIncidentAuditLogs(result?.task.properties)).toEqual([
      expect.objectContaining({
        diff: {
          field: 'AssetName',
          prevValue: report.AssetName,
          nextValue: 'New asset',
        },
      }),
    ]);
    const cleared = await patch({ AssetName: '', HandlingDate: '' });
    expect(getIncidentReport(cleared?.task.properties)).toEqual({
      ...report,
      AssetName: undefined,
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two countries',
    });
  });

  it.each([
    { CrossBorderImpact: true },
    { SuspectedUnlawfulAct: true },
    { DateOfDetection: '2999-01-01' },
    { DateOfDetection: '2026-02-02' },
    { HandlingDate: '2026-01-14' },
    { Description: '' },
  ])(
    'validates the complete merged report before writing: %j',
    async (changes) => {
      taskMock.findFirst.mockResolvedValue({
        id: 1,
        properties: {
          incident_report: { ...report, HandlingDate: '2026-02-01' },
        },
      });
      await expect(patch(changes)).rejects.toBeInstanceOf(z.ZodError);
      expect(taskMock.update).not.toHaveBeenCalled();
    }
  );

  it('validates conditional details against retained fields and permits clearing after disabling the flag', async () => {
    const previous = {
      ...report,
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two countries',
    };
    taskMock.findFirst.mockResolvedValue({
      id: 1,
      properties: { incident_report: previous },
    });
    await expect(
      patch({ CrossBorderImpactDetails: '' })
    ).rejects.toBeInstanceOf(z.ZodError);
    expect(taskMock.update).not.toHaveBeenCalled();
    const result = await patch({
      CrossBorderImpact: false,
      CrossBorderImpactDetails: '',
    });
    expect(getIncidentReport(result?.task.properties)).toEqual(report);
    reporterMock.mockResolvedValue(null);
    await expect(
      patch({ AssetName: 'Different asset' })
    ).rejects.toBeInstanceOf(IncidentReporterError);
  });

  it('rejects creation if another transaction creates the report before a retry', async () => {
    taskMock.findFirst
      .mockResolvedValueOnce({ id: 1, properties: {} })
      .mockResolvedValueOnce({
        id: 1,
        properties: { incident_report: report },
      });
    transactionMock.mockImplementation(async (operation) => {
      await operation(prisma);
      throw { code: 'P2034' };
    });
    await expect(save()).rejects.toMatchObject({ status: 409 });
    expect(taskMock.update).toHaveBeenCalledTimes(1);
    expect(transactionMock).toHaveBeenCalledTimes(2);
  });

  it('does not attempt a separate audit write when the atomic update fails', async () => {
    taskMock.update.mockRejectedValue(new Error('write failed'));
    await expect(save()).rejects.toThrow('write failed');
    expect(taskMock.update).toHaveBeenCalledTimes(1);
  });
});
