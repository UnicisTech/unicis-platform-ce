import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import { DocumentationError } from 'models/documentation-core';
import {
  getDocumentsForControl,
  getPolicyReferencesByControl,
} from 'models/documentation';

// Control mapping (v1.1): policies covering a control, or all references for a framework (SoA export).
export default documentationRoute({
  GET: async (req, res, ctx) => {
    const framework = queryString(req.query.framework);
    if (!framework) throw new DocumentationError('FRAMEWORK_REQUIRED', 400);
    const controlId = queryString(req.query.controlId);
    if (controlId) {
      return ok(res, await getDocumentsForControl(ctx, framework, controlId));
    }
    return ok(res, await getPolicyReferencesByControl(ctx, framework));
  },
});
