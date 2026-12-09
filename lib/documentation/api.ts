import type { NextApiRequest, NextApiResponse } from 'next';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { throwIfNoTeamAccess } from 'models/team';
import { ApiError } from '@/lib/errors';
import { isAllowed } from 'models/user';
import type { Action } from '@/lib/permissions';
import {
  DocumentationError,
  actorFromTeamMember,
  type DocContext,
} from 'models/documentation-core';
import { captureModuleError, type TrackedModule } from '@/lib/error-tracking';
import { FEATURE_TIER } from '@/lib/licensing/features';
import { hasPolicyHubLicense } from './license';
import { validateApiRequestBody } from '@/lib/api-validation';
import { logError } from '@/lib/logger';

export type DocHandler = (
  req: NextApiRequest,
  res: NextApiResponse,
  ctx: DocContext,
  teamMember: Awaited<ReturnType<typeof throwIfNoTeamAccess>>
) => Promise<unknown>;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** MCP and API-key calls identify themselves so audit events show the client. */
const clientOf = (req: NextApiRequest) =>
  typeof req.headers['x-unicis-client'] === 'string'
    ? (req.headers['x-unicis-client'] as string).slice(0, 60)
    : undefined;

/**
 * Wraps a documentation route: 405 with Allow, team auth, error mapping.
 * Permission checks live in the operations layer; the route adds the RBAC
 * action each method needs.
 */
export const documentationRoute =
  (
    handlers: Partial<Record<Method, DocHandler>>,
    options: { permissions?: Partial<Record<Method, Action>> } = {}
  ) =>
  async (req: NextApiRequest, res: NextApiResponse) => {
    const method = req.method as Method;
    const handler = handlers[method];

    if (!handler) {
      res.setHeader('Allow', Object.keys(handlers));
      return res.status(405).json({
        data: null,
        error: { message: `Method ${req.method} Not Allowed` },
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const teamMember = await throwIfNoTeamAccess(req, res);
      const action = options.permissions?.[method] ?? 'read';
      if (!isAllowed(teamMember.role, 'documentation', action)) {
        throw new ApiError(
          403,
          `You are not allowed to perform ${action} on documentation`
        );
      }
      const canUsePaidFeatures = await hasPolicyHubLicense(teamMember.teamId);
      if (method !== 'GET' && !canUsePaidFeatures) {
        return res.status(403).json({
          data: null,
          error: {
            code: 'LICENSE_REQUIRED',
            requiredTier: FEATURE_TIER.policyHub,
            message:
              'A valid Premium or Ultimate license is required for this Policy Hub action.',
          },
        });
      }
      const ctx: DocContext = {
        teamId: teamMember.teamId,
        teamSlug: teamMember.team.slug,
        actor: actorFromTeamMember(teamMember as never),
        canUsePaidFeatures,
        client: clientOf(req),
      };
      return await handler(req, res, ctx, teamMember);
    } catch (error) {
      return sendDocError(res, error);
    }
  };

export const sendDocError = (
  res: NextApiResponse,
  error: unknown,
  module: TrackedModule = 'policy-hub'
) => {
  if (res.headersSent) return;
  if (error instanceof DocumentationError) {
    return res.status(error.status).json({
      data: null,
      error: { message: error.message, code: error.code },
    });
  }
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      data: null,
      error: { message: error.message, code: 'FORBIDDEN' },
    });
  }
  if (error instanceof ZodError) {
    return res.status(400).json({
      data: null,
      error: {
        message: 'Invalid request',
        code: 'VALIDATION',
        issues: error.issues,
      },
    });
  }
  const message =
    error instanceof Error ? error.message : 'Something went wrong';
  if (message === 'Unauthorized' || message.includes('do not have access')) {
    return res
      .status(message === 'Unauthorized' ? 401 : 403)
      .json({ data: null, error: { message } });
  }
  logError('Unexpected error', error);
  captureModuleError(module, error);
  return res
    .status(500)
    .json({ data: null, error: { message: 'Internal server error' } });
};

export const ok = (res: NextApiResponse, data: unknown, status = 200) =>
  res.status(status).json({ data, error: null });

export const body = <S extends ZodTypeAny>(
  schema: S,
  req: NextApiRequest,
  res: NextApiResponse
): z.infer<S> | undefined =>
  validateApiRequestBody(schema, req.body ?? {}, res);

export const queryString = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export { clientIp } from './request';
