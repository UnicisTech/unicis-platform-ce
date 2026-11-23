import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { portalRoute, body, ok } from '@/lib/compliance-portal/api';
import {
  frameworkAssuranceSchema,
  frameworkKeySchema,
} from '@/lib/compliance-portal/validation';
import {
  clearFrameworkAssurance,
  setFrameworkAssurance,
} from 'models/compliance-portal';

export default portalRoute(
  {
    PUT: async (req, res, ctx) => {
      const input = body(frameworkAssuranceSchema, req, res);
      if (!input) return;
      const result = await setFrameworkAssurance(ctx.teamId, ctx.actor, input);
      trackServerEvent(MatomoEvent.PortalAssuranceSet, input.status);
      return ok(res, result);
    },
    DELETE: async (req, res, ctx) => {
      const input = body(frameworkKeySchema, req, res);
      if (!input) return;
      return ok(
        res,
        await clearFrameworkAssurance(ctx.teamId, ctx.actor, input.frameworkKey)
      );
    },
  },
  { PUT: 'update', DELETE: 'update' }
);
