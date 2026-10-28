import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { publishRevisionSchema } from '@/lib/validation/documentation';
import { withdrawSubmission } from 'models/documentation-revision';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(publishRevisionSchema, req, res);
      if (!input) return;
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      return ok(
        res,
        serializeForApi(await withdrawSubmission(ctx, docId, revisionId))
      );
    },
  },
  { permissions: { POST: 'update' } }
);
