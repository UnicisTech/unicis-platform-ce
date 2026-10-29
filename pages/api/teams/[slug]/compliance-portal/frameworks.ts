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
      return ok(res, await setFrameworkAssurance(ctx.teamId, ctx.actor, input));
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
