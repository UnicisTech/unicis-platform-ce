import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { addRecipientSchema } from '@/lib/validation/documentation';
import { DocumentationError } from 'models/documentation-core';
import {
  addRecipient,
  listRecipients,
  removeRecipient,
} from 'models/documentation-share';

export default documentationRoute(
  {
    GET: async (req, res, ctx) => {
      const shareLinkId = queryString(req.query.shareLinkId);
      if (!shareLinkId)
        throw new DocumentationError('SHARE_LINK_REQUIRED', 400);
      return ok(
        res,
        await listRecipients(ctx, queryString(req.query.docId)!, shareLinkId)
      );
    },
    POST: async (req, res, ctx) => {
      const input = body(addRecipientSchema, req, res);
      if (!input) return;
      const r = await addRecipient(ctx, queryString(req.query.docId)!, input);
      return ok(res, { id: r.id, name: r.name, email: r.email }, 201);
    },
    DELETE: async (req, res, ctx) => {
      const recipientId =
        queryString(req.query.recipientId) ?? req.body?.recipientId;
      if (!recipientId) throw new DocumentationError('RECIPIENT_REQUIRED', 400);
      return ok(
        res,
        await removeRecipient(ctx, queryString(req.query.docId)!, recipientId)
      );
    },
  },
  { permissions: { GET: 'share', POST: 'share', DELETE: 'share' } }
);
