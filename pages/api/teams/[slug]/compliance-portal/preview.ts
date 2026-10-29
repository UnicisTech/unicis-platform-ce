import { portalRoute, ok } from '@/lib/compliance-portal/api';
import { previewPortalView } from 'models/compliance-portal';
import { resolveLocale } from '@/lib/documentation/consent';

export default portalRoute({
  GET: async (req, res, ctx) =>
    ok(
      res,
      await previewPortalView(
        ctx.teamId,
        resolveLocale(
          typeof req.query.locale === 'string' ? req.query.locale : undefined
        )
      )
    ),
});
