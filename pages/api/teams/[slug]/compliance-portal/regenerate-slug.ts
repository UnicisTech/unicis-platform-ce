import { portalRoute, ok } from '@/lib/compliance-portal/api';
import { regeneratePortalSlug } from 'models/compliance-portal';

export default portalRoute(
  {
    POST: async (_req, res, ctx) =>
      ok(res, await regeneratePortalSlug(ctx.teamId, ctx.actor)),
  },
  { POST: 'update' }
);
