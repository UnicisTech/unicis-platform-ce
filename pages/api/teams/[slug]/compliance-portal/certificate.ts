import fs from 'fs';
import type formidable from 'formidable';
import { portalRoute, ok } from '@/lib/compliance-portal/api';
import { frameworkKeySchema } from '@/lib/compliance-portal/validation';
import { CertificateError } from '@/lib/compliance-portal/certificate';
import {
  getFrameworkCertificate,
  removeFrameworkCertificate,
  setFrameworkCertificate,
} from 'models/compliance-portal';
import { readFile } from 'models/attachment';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { logModuleEvent } from '@/lib/error-tracking';
import { ApiError } from '@/lib/errors';

// The upload is multipart, so Next's JSON body parser must stay off
export const config = { api: { bodyParser: false } };

const keyOf = (value: string | string[] | undefined) =>
  frameworkKeySchema.parse({
    frameworkKey: Array.isArray(value) ? value[0] : value,
  }).frameworkKey;

export default portalRoute(
  {
    GET: async (req, res, ctx) => {
      const file = await getFrameworkCertificate(
        ctx.teamId,
        keyOf(req.query.frameworkKey)
      );
      if (!file) throw new ApiError(404, 'No certificate uploaded');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`
      );
      return res.status(200).send(Buffer.from(file.data));
    },
    POST: async (req, res, ctx) => {
      const frameworkKey = keyOf(req.query.frameworkKey);
      let files: formidable.Files;
      try {
        ({ files } = await readFile(req));
      } catch {
        // formidable rejects files above maxFileSize (10 MB)
        throw new CertificateError('TOO_LARGE', 413);
      }
      const file = (
        Object.values(files)[0] as formidable.File[] | undefined
      )?.[0];
      if (!file) throw new CertificateError('FILE_REQUIRED', 400);
      try {
        const data = await fs.promises.readFile(file.filepath);
        const result = await setFrameworkCertificate(
          ctx.teamId,
          ctx.actor,
          frameworkKey,
          {
            filename: file.originalFilename,
            mimetype: file.mimetype,
            data,
          }
        );
        trackServerEvent(MatomoEvent.PortalCertificateUploaded);
        logModuleEvent('compliance-portal', 'Certificate uploaded', {
          frameworkKey,
        });
        return ok(res, result);
      } finally {
        await fs.promises.unlink(file.filepath).catch(() => undefined);
      }
    },
    DELETE: async (req, res, ctx) => {
      const frameworkKey = keyOf(req.query.frameworkKey);
      const result = await removeFrameworkCertificate(
        ctx.teamId,
        ctx.actor,
        frameworkKey
      );
      trackServerEvent(MatomoEvent.PortalCertificateRemoved);
      logModuleEvent('compliance-portal', 'Certificate removed', {
        frameworkKey,
      });
      return ok(res, result);
    },
  },
  { POST: 'update', DELETE: 'update' }
);
