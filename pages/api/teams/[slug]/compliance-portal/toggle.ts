import { logModuleEvent } from '@/lib/error-tracking';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { portalRoute, body, ok } from '@/lib/compliance-portal/api';
import { toggleSchema } from '@/lib/compliance-portal/validation';
import { setPortalEnabled } from 'models/compliance-portal';

export default portalRoute(
  {
    POST: async (req, res, ctx) => {
      const input = body(toggleSchema, req, res);
      if (!input) return;
      const result = await setPortalEnabled(
        ctx.teamId,
        ctx.actor,
        input.enabled
      );
      trackServerEvent(
        input.enabled ? MatomoEvent.PortalEnabled : MatomoEvent.PortalDisabled
      );
      logModuleEvent('compliance-portal', 'Portal toggled', {
        enabled: input.enabled,
      });
      return ok(res, result);
    },
  },
  { POST: 'update' },
  // Switching off must keep working after a downgrade; enabling is checked in the model
  { allowWhenUnentitled: true }
);
