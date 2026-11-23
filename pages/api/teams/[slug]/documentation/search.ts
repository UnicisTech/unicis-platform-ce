import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { searchDocumentation } from 'models/documentation';

export default documentationRoute({
  GET: async (req, res, ctx) =>
    ok(res, await searchDocumentation(ctx, queryString(req.query.q) ?? '')),
});
