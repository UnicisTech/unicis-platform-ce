import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { findVisibleDocument } from 'models/documentation';
import { listDocAudit } from 'models/documentation-core';
import { DocumentationError } from 'models/documentation-core';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute({
  GET: async (req, res, ctx) => {
    if (ctx.actor.role === 'MEMBER')
      throw new DocumentationError('FORBIDDEN', 403);
    const doc = await findVisibleDocument(ctx, queryString(req.query.docId)!);
    return ok(res, serializeForApi(await listDocAudit(ctx.teamId, doc.id)));
  },
});
