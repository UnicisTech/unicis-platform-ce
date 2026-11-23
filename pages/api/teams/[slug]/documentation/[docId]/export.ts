import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { documentationRoute, queryString } from '@/lib/documentation/api';
import { exportQuerySchema } from '@/lib/validation/documentation';
import { exportRevision } from '@/lib/documentation/export';
import { getDocumentation } from 'models/documentation';
import { getRevision } from 'models/documentation-revision';
import { DocumentationError, recordDocAudit } from 'models/documentation-core';

export default documentationRoute({
  GET: async (req, res, ctx) => {
    const query = exportQuerySchema.parse({
      revisionId: queryString(req.query.revisionId),
      format: queryString(req.query.format),
    });
    const docId = queryString(req.query.docId)!;
    const doc = await getDocumentation(ctx, docId);
    const revisionId =
      query.revisionId ?? doc.publishedRevision?.id ?? doc.currentRevision?.id;
    if (!revisionId) throw new DocumentationError('REVISION_NOT_FOUND', 404);
    const revision = await getRevision(ctx, docId, revisionId);
    // Members export published revisions only
    if (
      ctx.actor.role === 'MEMBER' &&
      !['PUBLISHED', 'DEPRECATED'].includes(revision.status)
    ) {
      throw new DocumentationError('FORBIDDEN', 403);
    }
    const file = await exportRevision({
      title: revision.title,
      content: revision.content,
      versionNumber: revision.versionNumber,
      language: doc.language,
      slug: doc.slug,
      format: query.format,
    });
    await recordDocAudit(ctx, {
      action: 'document.exported',
      documentationId: docId,
      revisionId,
      metadata: { format: query.format },
    });
    trackServerEvent(MatomoEvent.PolicyDocExported, query.format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`
    );
    return res.status(200).send(file.buffer);
  },
});
