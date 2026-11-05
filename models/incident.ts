import type { Session } from 'next-auth';
import type { AuditLog, Diff, IncidentReportInterface } from 'types';
import { incidentAuditFields } from '@/lib/incident';
import {
  appendTaskAuditLogs,
  deleteTaskProperty,
  getIncidentReport,
  setTaskProperty,
} from '@/lib/properties';
import { updateTaskPropertiesBySlugAndNumber } from 'models/properties';
import {
  incidentReportPatchSchema,
  incidentReportWriteSchema,
} from '@/lib/properties/schemas/incident';
import { ApiError } from '@/lib/errors';

export class IncidentReporterError extends Error {
  constructor() {
    super('Reporter must be a member of this team');
    this.name = 'IncidentReporterError';
  }
}

type IncidentSaveEvent = 'created' | 'updated';

const auditValue = (value: string | boolean | undefined): string =>
  value === undefined ? '' : String(value);

export const getDiff = (
  previous: IncidentReportInterface,
  next: IncidentReportInterface
): NonNullable<Diff>[] =>
  incidentAuditFields.flatMap((field) =>
    previous[field] === next[field]
      ? []
      : [
          {
            field,
            prevValue: auditValue(previous[field]),
            nextValue: auditValue(next[field]),
          },
        ]
  );

const createAuditLogs = (
  user: Session['user'],
  previous: IncidentReportInterface | undefined,
  next: IncidentReportInterface | undefined
): AuditLog[] => {
  const date = Date.now();
  if (!previous && next) {
    return [{ actor: user, date, event: 'created', diff: null }];
  }
  if (previous && !next) {
    return [{ actor: user, date, event: 'deleted', diff: null }];
  }
  if (!previous || !next) return [];
  return getDiff(previous, next).map((diff) => ({
    actor: user,
    date,
    event: 'updated',
    diff,
  }));
};

type IncidentWrite =
  | { operation: 'create'; nextReport: IncidentReportInterface }
  | { operation: 'update'; changes: Partial<IncidentReportInterface> };

const writeIncidentReport = async ({
  user,
  taskNumber,
  slug,
  write,
}: {
  user: Session['user'];
  taskNumber: number;
  slug: string;
  write: IncidentWrite;
}) => {
  const outcome: { event: IncidentSaveEvent | null } = { event: null };
  const task = await updateTaskPropertiesBySlugAndNumber({
    slug,
    taskNumber,
    mutate: async (properties, tx) => {
      const previous = getIncidentReport(properties);
      if (write.operation === 'create' && previous)
        throw new ApiError(409, 'Incident report already exists');
      if (write.operation === 'update' && !previous)
        throw new ApiError(404, 'Incident report not found');
      // Re-read, merge and validate on every transaction attempt. Never merge a
      // client snapshot outside the transaction or default omitted patch flags.
      const nextReport = incidentReportWriteSchema.parse(
        write.operation === 'create'
          ? write.nextReport
          : { ...previous, ...incidentReportPatchSchema.parse(write.changes) }
      );
      const reporter = await tx.teamMember.findFirst({
        where: { userId: nextReport.ReporterId, team: { slug } },
        select: { id: true },
      });
      if (!reporter) throw new IncidentReporterError();

      const logs = createAuditLogs(user, previous, nextReport);
      // Reassigned on every retry; analytics only use the committed attempt.
      outcome.event =
        logs.length > 0 ? (previous ? 'updated' : 'created') : null;
      const nextProperties = setTaskProperty(
        properties,
        'incident_report',
        nextReport
      );
      return logs.length > 0
        ? appendTaskAuditLogs(nextProperties, 'incident_audit_logs', logs)
        : nextProperties;
    },
  });

  return task ? { task, event: outcome.event } : null;
};

type IncidentTarget = {
  user: Session['user'];
  taskNumber: number;
  slug: string;
};

export const createIncidentReport = ({
  nextReport,
  ...target
}: IncidentTarget & {
  nextReport: IncidentReportInterface;
}) =>
  writeIncidentReport({
    ...target,
    write: { operation: 'create', nextReport },
  });

export const updateIncidentReport = ({
  changes,
  ...target
}: IncidentTarget & {
  changes: Partial<IncidentReportInterface>;
}) =>
  writeIncidentReport({ ...target, write: { operation: 'update', changes } });

export const deleteIncidentReport = async ({
  user,
  taskNumber,
  slug,
}: {
  user: Session['user'];
  taskNumber: number;
  slug: string;
}) =>
  updateTaskPropertiesBySlugAndNumber({
    slug,
    taskNumber,
    mutate: (properties) => {
      const logs = createAuditLogs(
        user,
        getIncidentReport(properties),
        undefined
      );
      const nextProperties = deleteTaskProperty(properties, 'incident_report');
      return logs.length > 0
        ? appendTaskAuditLogs(nextProperties, 'incident_audit_logs', logs)
        : nextProperties;
    },
  });
