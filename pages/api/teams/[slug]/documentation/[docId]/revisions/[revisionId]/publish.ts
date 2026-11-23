import { logModuleEvent } from '@/lib/error-tracking';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { publishRevisionSchema } from '@/lib/validation/documentation';
import { publishRevision } from 'models/documentation-revision';
import { DocumentationError } from 'models/documentation-core';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(publishRevisionSchema, req, res);
      if (!input) return;
      // MCP/API clients must confirm publication explicitly (spec 14)
      if (ctx.client && input.confirm !== true) {
        throw new DocumentationError('CONFIRMATION_REQUIRED', 400);
      }
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      const revision = await publishRevision(ctx, docId, revisionId);
      trackServerEvent(MatomoEvent.PolicyRevisionPublished);
      logModuleEvent('policy-hub', 'Revision published', { docId });
      return ok(res, serializeForApi(revision));
    },
  },
  { permissions: { POST: 'update' } }
);
