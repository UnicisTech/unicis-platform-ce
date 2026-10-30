import { logModuleEvent } from '@/lib/error-tracking';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { portalRoute, ok } from '@/lib/compliance-portal/api';
import { regeneratePortalSlug } from 'models/compliance-portal';

export default portalRoute(
  {
    POST: async (_req, res, ctx) => {
      const result = await regeneratePortalSlug(ctx.teamId, ctx.actor);
      trackServerEvent(MatomoEvent.PortalLinkRegenerated);
      logModuleEvent('compliance-portal', 'Portal link regenerated');
      return ok(res, result);
    },
  },
  { POST: 'update' }
);
