import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  documentationRoute,
  ok,
  queryString,
  clientIp,
} from '@/lib/documentation/api';
import {
  acknowledgeInApp,
  acknowledgementsToCsv,
  listAcknowledgements,
  type AckFilters,
} from 'models/documentation-share';
import { recordDocAudit } from 'models/documentation-core';

export default documentationRoute(
  {
    GET: async (req, res, ctx) => {
      const q = req.query;
      const filters: AckFilters = {
        version: q.version ? Number(queryString(q.version)) : undefined,
        status: queryString(q.status) as AckFilters['status'],
        source: queryString(q.source) as AckFilters['source'],
        from: queryString(q.from),
        to: queryString(q.to),
      };
      const docId = queryString(q.docId)!;
      const summary = await listAcknowledgements(ctx, docId, filters);
      if (queryString(q.format) === 'csv') {
        await recordDocAudit(ctx, {
          action: 'acknowledgements.exported',
          documentationId: docId,
        });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="acknowledgements.csv"'
        );
        return res.status(200).send(acknowledgementsToCsv(summary));
      }
      return ok(res, summary);
    },
    // In-app acknowledgement by a logged-in member (spec 7.9)
    POST: async (req, res, ctx) => {
      const result = await acknowledgeInApp(
        ctx,
        queryString(req.query.docId)!,
        {
          locale:
            typeof req.body?.locale === 'string' ? req.body.locale : undefined,
          ip: clientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
        }
      );
      trackServerEvent(MatomoEvent.PolicyAcknowledged, 'In-App');
      return ok(res, result);
    },
  },
  { permissions: { GET: 'view_acknowledgements', POST: 'read' } }
);
