import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  apiGet,
  apiPost,
  apiPatch,
  apiDelete,
  type Task,
} from '../services/api.js';
import { getIncidentReport } from '../task-properties.js';
import {
  incidentReportPatchSchema,
  incidentReportWriteSchema,
} from '../incident-schema.js';

const parameters = {
  slug: z.string().trim().min(1).describe('Team slug'),
  taskNumber: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .describe('Task number; the incident reference is INC-{taskNumber}'),
};
const taskPath = (slug: string, taskNumber: number) =>
  `/api/teams/${encodeURIComponent(slug)}/tasks/${taskNumber}`;

export function registerIncidentTools(server: McpServer): void {
  server.registerTool(
    'unicis_get_incident',
    {
      title: 'Get Incident Report for Task',
      description:
        'Read the incident report linked to a task. The task supplies the incident name and INC reference. Returns all report fields, or a null report if none is linked.',
      inputSchema: z.object(parameters).strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ slug, taskNumber }) => {
      const task = await apiGet<Task>(
        `${taskPath(slug, taskNumber)}?includeComments=false`
      );
      const report = getIncidentReport(task.properties) ?? null;
      const result = {
        taskNumber,
        reference: `INC-${taskNumber}`,
        title: task.title,
        report,
      };
      return {
        content: [
          {
            type: 'text',
            text: report
              ? JSON.stringify(result, null, 2)
              : `No incident report linked to task #${taskNumber}.`,
          },
        ],
        structuredContent: result,
      };
    }
  );

  server.registerTool(
    'unicis_create_incident',
    {
      title: 'Create Incident Report for Task',
      description:
        'Create an incident report on an existing task that has no report. Supply the complete report, including a current team member User.id as ReporterId. Returns a conflict if a report already exists; use unicis_update_incident to edit it. Dates use YYYY-MM-DD; detection cannot be in the future (UTC), and handling cannot precede detection. Text limits are 200 characters for AssetName and 2000 for descriptions. True legal/cross-border flags require their details.',
      inputSchema: z
        .object({
          ...parameters,
          report: incidentReportWriteSchema.describe(
            'Complete incident report'
          ),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ slug, taskNumber, report }) => {
      await apiPost(`${taskPath(slug, taskNumber)}/incident`, {
        nextReport: report,
      });
      return {
        content: [
          {
            type: 'text',
            text: `Incident report INC-${taskNumber} created on task #${taskNumber}.`,
          },
        ],
      };
    }
  );

  server.registerTool(
    'unicis_update_incident',
    {
      title: 'Update Incident Report for Task',
      description:
        'Update only supplied fields of an existing incident report. For example, changes: { AssetName: "New asset" }. Omitted fields and flags are preserved; use an empty string to clear an optional text/date field. Required fields cannot be cleared. The REST API merges changes with the current report inside a transaction, validates the complete result and records changes from database state. Returns not found if the report does not exist. Legal/cross-border details and date ordering must remain valid after merging.',
      inputSchema: z
        .object({
          ...parameters,
          changes: incidentReportPatchSchema.describe(
            'Only incident fields to change; omitted fields are preserved'
          ),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ slug, taskNumber, changes }) => {
      await apiPatch(`${taskPath(slug, taskNumber)}/incident`, { changes });
      return {
        content: [
          {
            type: 'text',
            text: `Incident report INC-${taskNumber} updated on task #${taskNumber}.`,
          },
        ],
      };
    }
  );

  server.registerTool(
    'unicis_delete_incident',
    {
      title: 'Delete Incident Report from Task',
      description:
        'Remove the incident report from a task. The task, attachments, other module data and incident audit history are retained. Repeated deletion does not create duplicate audit events.',
      inputSchema: z.object(parameters).strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ slug, taskNumber }) => {
      await apiDelete(`${taskPath(slug, taskNumber)}/incident`);
      return {
        content: [
          {
            type: 'text',
            text: `Incident report INC-${taskNumber} removed from task #${taskNumber}.`,
          },
        ],
      };
    }
  );
}
