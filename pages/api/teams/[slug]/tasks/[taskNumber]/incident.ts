import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import { getTeamEntitlement } from '@/lib/licensing/access';
import { hasFeatureTier } from '@/lib/licensing/features';
import {
  deleteIncidentReport,
  IncidentReporterError,
  createIncidentReport,
  updateIncidentReport,
} from 'models/incident';
import { validateApiInput, validateApiRequestBody } from '@/lib/api-validation';
import {
  getIncidentReport,
  incidentWriteRequestSchema,
  incidentPatchRequestSchema,
} from '@/lib/properties';
import { ApiError } from '@/lib/errors';
import { serializeForApi } from '@/lib/serialize';
import { captureModuleError } from '@/lib/error-tracking';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { logError } from '@/lib/logger';

const taskParametersSchema = z.object({
  slug: z.string().min(1),
  taskNumber: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value > 0),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!['POST', 'PATCH', 'DELETE'].includes(req.method ?? '')) {
    res.setHeader('Allow', ['POST', 'PATCH', 'DELETE']);
    return res.status(405).json({
      data: null,
      error: { message: `Method ${req.method} Not Allowed` },
    });
  }

  const parameters = validateApiInput(
    taskParametersSchema,
    req.query,
    res,
    'Invalid task parameters'
  );
  if (!parameters) return;

  try {
    const teamMember = await throwIfNoTeamAccess(req, res);
    // Attaching/removing a report updates a task; it does not create/delete it.
    throwIfNotAllowed(teamMember, 'task', 'update');
    const { tier } = await getTeamEntitlement(teamMember.teamId);
    if (!hasFeatureTier(tier, 'incidentManagement')) {
      throw new ApiError(
        403,
        'Incident Management is not included in your plan'
      );
    }
    const { slug, taskNumber } = parameters;

    if (req.method === 'POST' || req.method === 'PATCH') {
      const target = { user: teamMember.user, slug, taskNumber };
      let result;
      if (req.method === 'POST') {
        const body = validateApiRequestBody(
          incidentWriteRequestSchema,
          req.body,
          res
        );
        if (!body) return;
        result = await createIncidentReport({
          ...target,
          nextReport: body.nextReport,
        });
      } else {
        const body = validateApiRequestBody(
          incidentPatchRequestSchema,
          req.body,
          res
        );
        if (!body) return;
        result = await updateIncidentReport({
          ...target,
          changes: body.changes,
        });
      }
      if (!result) {
        return res.status(404).json({
          data: null,
          error: { message: 'Task not found' },
        });
      }

      if (result.event) {
        trackServerEvent(
          result.event === 'created'
            ? MatomoEvent.IncidentCreated
            : MatomoEvent.IncidentUpdated,
          getIncidentReport(result.task.properties)?.Severity
        );
      }
      return res.status(200).json({
        data: { task: serializeForApi(result.task) },
        error: null,
      });
    }

    const task = await deleteIncidentReport({
      user: teamMember.user,
      slug,
      taskNumber,
    });
    if (!task) {
      return res.status(404).json({
        data: null,
        error: { message: 'Task not found' },
      });
    }
    return res.status(200).json({ data: {}, error: null });
  } catch (error) {
    // The shared Bearer authentication helper may already have sent an error.
    if (res.headersSent || res.writableEnded) return;
    if (error instanceof IncidentReporterError) {
      return res.status(400).json({
        data: null,
        error: {
          message: 'Invalid request body',
          issues: [
            {
              path: [
                req.method === 'PATCH' ? 'changes' : 'nextReport',
                'ReporterId',
              ],
              message: error.message,
            },
          ],
        },
      });
    }
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        data: null,
        error: {
          message: 'Invalid request body',
          issues: error.issues.map(({ path, message }) => ({
            path: [req.method === 'PATCH' ? 'changes' : 'nextReport', ...path],
            message,
          })),
        },
      });
    }
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        data: null,
        error: { message: error.message },
      });
    }
    captureModuleError('incident', error, {
      method: req.method,
    });
    logError('Incident report operation failed', error);
    return res.status(500).json({
      data: null,
      error: { message: 'Unable to save incident report' },
    });
  }
}
