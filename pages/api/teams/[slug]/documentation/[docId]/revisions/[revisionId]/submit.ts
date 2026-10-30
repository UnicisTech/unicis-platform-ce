import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { submitRevisionSchema } from '@/lib/validation/documentation';
import { submitForApproval } from 'models/documentation-revision';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(submitRevisionSchema, req, res);
      if (!input) return;
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      const revision = await submitForApproval(ctx, docId, revisionId, input);
      trackServerEvent(MatomoEvent.PolicyRevisionSubmitted);
      return ok(res, serializeForApi(revision));
    },
  },
  { permissions: { POST: 'update' } }
);
