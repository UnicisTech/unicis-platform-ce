import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { ensureOpenDraft } from 'models/documentation-revision';

// Returns the single open draft, creating one from the published revision when
// the editor needs a revision to attach files to.
export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const draft = await ensureOpenDraft(ctx, queryString(req.query.docId)!);
      return ok(res, {
        id: draft.id,
        versionNumber: draft.versionNumber,
        status: draft.status,
      });
    },
  },
  { permissions: { POST: 'update' } }
);
