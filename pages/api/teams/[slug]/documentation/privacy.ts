import { z } from 'zod';
import { documentationRoute, body, ok } from '@/lib/documentation/api';
import { anonymizeByEmail } from 'models/documentation-share';

const schema = z.object({
  email: z.string().email().max(254),
  confirm: z.literal(true),
});

// Verified erasure request: anonymizes personal fields, keeps hashes and counts.
export default documentationRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(schema, req, res);
      if (!input) return;
      return ok(res, await anonymizeByEmail(ctx, input.email));
    },
  },
  { permissions: { POST: 'update' } }
);
