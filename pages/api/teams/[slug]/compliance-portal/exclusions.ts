import { portalRoute, body, ok } from '@/lib/compliance-portal/api';
import { exclusionSchema } from '@/lib/compliance-portal/validation';
import { addExclusion, removeExclusion } from 'models/compliance-portal';

export default portalRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(exclusionSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await addExclusion(ctx.teamId, ctx.actor, input.kind, input.sourceId)
      );
    },
    DELETE: async (req, res, ctx) => {
      const input = body(exclusionSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await removeExclusion(ctx.teamId, ctx.actor, input.kind, input.sourceId)
      );
    },
  },
  { POST: 'update', DELETE: 'update' }
);
