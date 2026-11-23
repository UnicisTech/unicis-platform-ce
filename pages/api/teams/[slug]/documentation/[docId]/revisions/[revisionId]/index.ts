import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { getRevision } from 'models/documentation-revision';

export default documentationRoute({
  GET: async (req, res, ctx) =>
    ok(
      res,
      await getRevision(
        ctx,
        queryString(req.query.docId)!,
        queryString(req.query.revisionId)!
      )
    ),
});
