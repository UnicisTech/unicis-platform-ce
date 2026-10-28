import { documentationRoute, ok } from '@/lib/documentation/api';
import { getDocumentationDashboardStats } from 'models/documentation-share';

// Dashboard card: published, reviews, approvals and acknowledgement coverage.
export default documentationRoute({
  GET: async (_req, res, ctx) =>
    ok(res, await getDocumentationDashboardStats(ctx)),
});
