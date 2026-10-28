import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import {
  completeReviewSchema,
  reviewCycleSchema,
} from '@/lib/validation/documentation';
import {
  completeReview,
  listReviews,
  setReviewCycle,
} from 'models/documentation-revision';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(
        res,
        serializeForApi(await listReviews(ctx, queryString(req.query.docId)!))
      ),
    POST: async (req, res, ctx) => {
      const input = body(completeReviewSchema, req, res);
      if (!input) return;
      return ok(
        res,
        serializeForApi(
          await completeReview(ctx, queryString(req.query.docId)!, input)
        )
      );
    },
    PUT: async (req, res, ctx) => {
      const input = body(reviewCycleSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await setReviewCycle(ctx, queryString(req.query.docId)!, input)
      );
    },
  },
  { permissions: { PUT: 'update' } }
);
