import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import {
  revokeShareLinkSchema,
  shareLinkSchema,
} from '@/lib/validation/documentation';
import {
  createShareLink,
  listShareLinks,
  revokeShareLink,
} from 'models/documentation-share';

export default documentationRoute(
  {
    GET: async (req, res, ctx) =>
      ok(res, await listShareLinks(ctx, queryString(req.query.docId)!)),
    POST: async (req, res, ctx) => {
      const input = body(shareLinkSchema, req, res);
      if (!input) return;
      const link = await createShareLink(
        ctx,
        queryString(req.query.docId)!,
        input
      );
      trackServerEvent(MatomoEvent.PolicyShareLinkCreated);
      return ok(res, link, 201);
    },
    DELETE: async (req, res, ctx) => {
      const input = body(revokeShareLinkSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await revokeShareLink(
          ctx,
          queryString(req.query.docId)!,
          input.shareLinkId
        )
      );
    },
  },
  { permissions: { GET: 'share', POST: 'share', DELETE: 'share' } }
);
