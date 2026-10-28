import { documentationRoute, ok } from '@/lib/documentation/api';
import {
  listMyAcknowledgements,
  listPendingAcknowledgements,
} from 'models/documentation-share';
import { serializeForApi } from '@/lib/serialize';

export default documentationRoute({
  GET: async (_req, res, ctx) =>
    ok(res, {
      pending:
        ctx.actor.role === 'AUDITOR'
          ? []
          : await listPendingAcknowledgements(
              ctx.teamId,
              ctx.actor.userId,
              ctx.actor.role
            ),
      history: serializeForApi(await listMyAcknowledgements(ctx)),
    }),
});
