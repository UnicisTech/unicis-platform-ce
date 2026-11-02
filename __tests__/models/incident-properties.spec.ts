jest.mock('lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    task: { findFirst: jest.fn(), update: jest.fn() },
    teamMember: { findFirst: jest.fn() },
  },
}));

import { prisma } from 'lib/prisma';
import {
  deleteIncidentReport,
  getDiff,
  IncidentReporterError,
  saveIncidentReport,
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
  saveIncidentReport({ user, slug: 'team', taskNumber: 7, nextReport });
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
    const result = await save({ ...report, Severity: 'critical' });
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
    const result = await save();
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
      .mockResolvedValueOnce({ id: 1, properties: {} })
      .mockResolvedValueOnce({
        id: 1,
        properties: {
          incident_report: { ...report, Severity: 'low' },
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
    const result = await save();
    expect(transactionMock).toHaveBeenCalledTimes(2);
    expect(reporterMock).toHaveBeenCalledTimes(2);
    expect(result?.event).toBe('updated');
    expect(result?.task.properties).toHaveProperty('concurrent_module', {
      preserved: true,
    });
    expect(getIncidentAuditLogs(result?.task.properties)).toEqual([
      expect.objectContaining({
        event: 'updated',
        diff: { field: 'Severity', prevValue: 'low', nextValue: 'high' },
      }),
    ]);
  });

  it('does not attempt a separate audit write when the atomic update fails', async () => {
    taskMock.update.mockRejectedValue(new Error('write failed'));
    await expect(save()).rejects.toThrow('write failed');
    expect(taskMock.update).toHaveBeenCalledTimes(1);
  });
});
