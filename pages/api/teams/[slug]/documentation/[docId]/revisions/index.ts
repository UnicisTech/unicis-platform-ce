import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { createRevisionSchema } from '@/lib/validation/documentation';
import { createRevision, listRevisions } from 'models/documentation-revision';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(res, await listRevisions(ctx, queryString(req.query.docId)!)),
    POST: async (req, res, ctx) => {
      const input = body(createRevisionSchema, req, res);
      if (!input) return;
      const result = await createRevision(
        ctx,
        queryString(req.query.docId)!,
        input
      );
      return ok(
        res,
        {
          unchanged: result.unchanged,
          revision: serializeForApi(result.revision),
        },
        result.unchanged ? 200 : 201
      );
    },
  },
  { permissions: { POST: 'update' } }
);
