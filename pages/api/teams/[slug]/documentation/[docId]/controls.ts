import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { controlsSchema } from '@/lib/validation/documentation';
import {
  listDocumentControls,
  setDocumentControls,
} from 'models/documentation';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(res, await listDocumentControls(ctx, queryString(req.query.docId)!)),
    PUT: async (req, res, ctx) => {
      const input = body(controlsSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await setDocumentControls(
          ctx,
          queryString(req.query.docId)!,
          input.controls
        )
      );
    },
  },
  { permissions: { PUT: 'update' } }
);
