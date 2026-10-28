import { documentationRoute, body, ok } from '@/lib/documentation/api';
import { settingsSchema } from '@/lib/validation/documentation';
import {
  getDocumentationSettings,
  updateDocumentationSettings,
  isSharingAvailable,
} from 'models/documentation-core';

export default documentationRoute(
  {
    GET: async (_req, res, ctx) =>
      ok(res, {
        ...(await getDocumentationSettings(ctx.teamId)),
        sharingEnabled: isSharingAvailable(),
      }),
    PUT: async (req, res, ctx) => {
      const input = body(settingsSchema, req, res);
      if (!input) return;
      await updateDocumentationSettings(ctx, input);
      return ok(res, await getDocumentationSettings(ctx.teamId));
    },
  },
  { permissions: { PUT: 'update' } }
);
