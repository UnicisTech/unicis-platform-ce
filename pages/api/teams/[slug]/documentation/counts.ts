import { documentationRoute, ok } from '@/lib/documentation/api';
import {
  getDocumentCountsByTask,
  getDocumentationCounts,
} from 'models/documentation';

export default documentationRoute({
  GET: async (_req, res, ctx) =>
    ok(res, {
      ...(await getDocumentationCounts(ctx)),
      byTask: await getDocumentCountsByTask(ctx.teamId),
    }),
});
