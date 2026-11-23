import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { portalRoute, body, ok } from '@/lib/compliance-portal/api';
import { portalSettingsSchema } from '@/lib/compliance-portal/validation';
import env from '@/lib/env';
import {
  getExclusionCandidates,
  getPortalSettingsView,
  updatePortalSettings,
} from 'models/compliance-portal';

export default portalRoute(
  {
    GET: async (_req, res, ctx) => {
      const settings = await getPortalSettingsView(ctx.teamId);
      return ok(res, {
        ...settings,
        appUrl: env.appUrl,
        candidates: await getExclusionCandidates(ctx.teamId),
      });
    },
    PUT: async (req, res, ctx) => {
      const input = body(portalSettingsSchema, req, res);
      if (!input) return;
      const result = await updatePortalSettings(ctx.teamId, ctx.actor, input);
      trackServerEvent(MatomoEvent.PortalSettingsSaved);
      return ok(res, result);
    },
  },
  { PUT: 'update' }
);
