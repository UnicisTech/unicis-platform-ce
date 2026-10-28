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
      return ok(
        res,
        serializeForApi(await publishRevision(ctx, docId, revisionId))
      );
    },
  },
  { permissions: { POST: 'update' } }
);
