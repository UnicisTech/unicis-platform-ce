import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { submitRevisionSchema } from '@/lib/validation/documentation';
import { submitForApproval } from 'models/documentation-revision';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(submitRevisionSchema, req, res);
      if (!input) return;
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      return ok(
        res,
        serializeForApi(await submitForApproval(ctx, docId, revisionId, input))
      );
    },
  },
  { permissions: { POST: 'update' } }
);
