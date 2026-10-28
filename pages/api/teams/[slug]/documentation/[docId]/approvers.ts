import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { approversSchema } from '@/lib/validation/documentation';
import { assignApprovers, listApprovers } from 'models/documentation';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(res, await listApprovers(ctx, queryString(req.query.docId)!)),
    PUT: async (req, res, ctx) => {
      const input = body(approversSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await assignApprovers(ctx, queryString(req.query.docId)!, input)
      );
    },
  },
  { permissions: { PUT: 'update' } }
);
