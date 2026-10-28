import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { sendInvitationsSchema } from '@/lib/validation/documentation';
import { DocumentationError } from 'models/documentation-core';
import { sendInvitations } from 'models/documentation-share';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(sendInvitationsSchema, req, res);
      if (!input) return;
      // MCP and API callers must confirm explicitly (spec 14)
      if (ctx.client && input.confirm !== true) {
        throw new DocumentationError('CONFIRMATION_REQUIRED', 400);
      }
      return ok(
        res,
        await sendInvitations(
          ctx,
          queryString(req.query.docId)!,
          input.shareLinkId
        )
      );
    },
  },
  { permissions: { POST: 'share' } }
);
