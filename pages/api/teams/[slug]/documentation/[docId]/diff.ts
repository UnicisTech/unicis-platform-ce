import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { DocumentationError } from 'models/documentation-core';
import { diffRevisions } from 'models/documentation-revision';

export default documentationRoute({
  GET: async (req, res, ctx) => {
    const from = queryString(req.query.from);
    const to = queryString(req.query.to);
    if (!from || !to) throw new DocumentationError('FROM_AND_TO_REQUIRED', 400);
    return ok(
      res,
      await diffRevisions(ctx, queryString(req.query.docId)!, from, to)
    );
  },
});
