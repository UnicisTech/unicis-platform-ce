import type { NextApiRequest, NextApiResponse } from 'next';
import { resolvePublicPortal } from 'models/compliance-portal';
import { allowPublicRequest } from '@/lib/compliance-portal/limit';
import { resolveLocale } from '@/lib/documentation/consent';

/**
 * Public JSON of the PortalView DTO. Unknown slug, retired slug, disabled
 * portal and non-entitled plan are indistinguishable 404s.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: { message: 'Method Not Allowed' } });
  }
  if (!(await allowPublicRequest(req))) {
    return res.status(429).json({ error: { message: 'Too many requests' } });
  }
  const lang = resolveLocale(
    typeof req.query.lang === 'string' ? req.query.lang : undefined
  );
  const portal = await resolvePublicPortal(String(req.query.slug), lang);
  if (!portal) {
    return res.status(404).json({ error: { message: 'Not found' } });
  }
  return res.status(200).json(portal.view);
}
