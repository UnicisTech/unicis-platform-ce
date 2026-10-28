import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import {
  createDocumentationSchema,
  listQuerySchema,
} from '@/lib/validation/documentation';
import { createDocumentation, listDocumentation } from 'models/documentation';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    GET: async (req, res, ctx) => {
      const query = listQuerySchema.parse({
        page: queryString(req.query.page),
        status: queryString(req.query.status),
        visibility: queryString(req.query.visibility),
        type: queryString(req.query.type),
        classification: queryString(req.query.classification),
        ownerId: queryString(req.query.ownerId),
        search: queryString(req.query.search),
        overdue: queryString(req.query.overdue),
      });
      return ok(res, await listDocumentation(ctx, query));
    },
    POST: async (req, res, ctx) => {
      const input = body(createDocumentationSchema, req, res);
      if (!input) return;
      const doc = await createDocumentation(ctx, input);
      return ok(res, serializeForApi(doc), 201);
    },
  },
  { permissions: { POST: 'create' } }
);
