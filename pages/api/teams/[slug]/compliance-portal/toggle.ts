import { portalRoute, body, ok } from '@/lib/compliance-portal/api';
import { toggleSchema } from '@/lib/compliance-portal/validation';
import { setPortalEnabled } from 'models/compliance-portal';

export default portalRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(toggleSchema, req, res);
      if (!input) return;
      return ok(
        res,
        await setPortalEnabled(ctx.teamId, ctx.actor, input.enabled)
      );
    },
  },
  { POST: 'update' }
);
