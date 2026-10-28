import { z } from 'zod';
import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { archiveDocumentation } from 'models/documentation';
import { DocumentationError } from 'models/documentation-core';
import { serializeForApi } from '@/lib/serialize';

const archiveSchema = z.object({ confirm: z.literal(true).optional() });

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(archiveSchema, req, res);
      if (!input) return;
      // MCP/API clients must confirm archiving explicitly (spec 14)
      if (ctx.client && input.confirm !== true) {
        throw new DocumentationError('CONFIRMATION_REQUIRED', 400);
      }
      return ok(
        res,
        serializeForApi(
          await archiveDocumentation(ctx, queryString(req.query.docId)!)
        )
      );
    },
  },
  { permissions: { POST: 'update' } }
);
