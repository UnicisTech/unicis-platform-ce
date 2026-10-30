import { logModuleEvent } from '@/lib/error-tracking';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import { decisionSchema } from '@/lib/validation/documentation';
import { decideApproval } from 'models/documentation-revision';

// Authorization is "assigned approver"; any role with read access may reach it.
export default documentationRoute({
  POST: async (req, res, ctx) => {
    const input = body(decisionSchema, req, res);
    if (!input) return;
    const result = await decideApproval(
      ctx,
      queryString(req.query.docId)!,
      queryString(req.query.revisionId)!,
      input
    );
    trackServerEvent(MatomoEvent.PolicyApprovalDecided, input.decision);
    logModuleEvent('policy-hub', 'Approval decided', {
      decision: input.decision,
    });
    return ok(res, result);
  },
});
