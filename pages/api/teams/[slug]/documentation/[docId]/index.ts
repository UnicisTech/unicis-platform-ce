import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { updateDocumentationSchema } from '@/lib/validation/documentation';
import {
  deleteDocumentation,
  getDocumentation,
  updateDocumentation,
} from 'models/documentation';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(res, await getDocumentation(ctx, queryString(req.query.docId)!)),
    PUT: async (req, res, ctx) => {
      const patch = body(updateDocumentationSchema, req, res);
      if (!patch) return;
      const doc = await updateDocumentation(
        ctx,
        queryString(req.query.docId)!,
        patch
      );
      return ok(res, serializeForApi(doc));
    },
    DELETE: async (req, res, ctx) =>
      ok(res, await deleteDocumentation(ctx, queryString(req.query.docId)!)),
  },
  { permissions: { PUT: 'update', DELETE: 'delete' } }
);
