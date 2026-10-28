import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { importRecipientsSchema } from '@/lib/validation/documentation';
import { importRecipients } from 'models/documentation-share';

export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(importRecipientsSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await importRecipients(ctx, queryString(req.query.docId)!, input)
      );
    },
  },
  { permissions: { POST: 'share' } }
);
