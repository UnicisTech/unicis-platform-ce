import fs from 'fs';
import type { NextApiRequest, NextApiResponse } from 'next';
import type formidable from 'formidable';
import { documentationRoute, ok, queryString } from '@/lib/documentation/api';
import {
  checkExtensionAndMIMEType,
  readFile,
  saveFileAsRevisionAttachment,
  findAttachmentById,
  deleteAttachment,
} from 'models/attachment';
import { DocumentationError } from 'models/documentation-core';
import {
  assertDraftAttachable,
  refreshDraftHash,
  getRevision,
} from 'models/documentation-revision';
import { prisma } from '@/lib/prisma';

export const config = { api: { bodyParser: false } };

const route = documentationRoute(
  {
    GET: async (req, res, ctx) => {
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      const attachmentId = queryString(req.query.id);
      const revision = await getRevision(ctx, docId, revisionId); // enforces visibility
      if (!attachmentId) return ok(res, revision.attachments);
      const attachment = await findAttachmentById(attachmentId);
      if (
        !attachment ||
        !revision.attachments.some((a) => a.id === attachmentId)
      ) {
        throw new DocumentationError('ATTACHMENT_NOT_FOUND', 404);
      }
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`
      );
      return res.status(200).send(Buffer.from(attachment.fileData));
    },
    POST: async (req, res, ctx) => {
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      await assertDraftAttachable(ctx, docId, revisionId);
      const { files } = await readFile(req);
      const file = (
        Object.values(files)[0] as formidable.File[] | undefined
      )?.[0];
      if (!file) throw new DocumentationError('FILE_REQUIRED', 400);
      if (!checkExtensionAndMIMEType(file)) {
        await fs.promises.unlink(file.filepath).catch(() => undefined);
        throw new DocumentationError('UNSUPPORTED_FILE_TYPE', 415);
      }
      try {
        const created = await saveFileAsRevisionAttachment(revisionId, file);
        await refreshDraftHash(revisionId);
        return ok(res, created, 201);
      } catch (error) {
        if ((error as Error).message === 'fileContentMismatch') {
          throw new DocumentationError('FILE_CONTENT_MISMATCH', 422);
        }
        throw error;
      }
    },
    DELETE: async (req, res, ctx) => {
      const docId = queryString(req.query.docId)!;
      const revisionId = queryString(req.query.revisionId)!;
      await assertDraftAttachable(ctx, docId, revisionId);
      const id = queryString(req.query.id);
      const attachment = id
        ? await prisma.attachment.findFirst({
            where: { id, documentationRevisionId: revisionId },
          })
        : null;
      if (!attachment)
        throw new DocumentationError('ATTACHMENT_NOT_FOUND', 404);
      await deleteAttachment(attachment.id);
      await refreshDraftHash(revisionId);
      return ok(res, {});
    },
  },
  { permissions: { POST: 'update', DELETE: 'update' } }
);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  return route(req, res);
}
