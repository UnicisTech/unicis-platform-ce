import type { NextApiRequest, NextApiResponse } from 'next';
import { allowPublicRequest } from '@/lib/compliance-portal/limit';
import { frameworkKeySchema } from '@/lib/compliance-portal/validation';
import { isPortalSlug } from '@/lib/compliance-portal/slug';
import { getPublicCertificate } from 'models/compliance-portal';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: { message: 'Method Not Allowed' } });
  }
  if (!(await allowPublicRequest(req))) {
    return res.status(429).json({ error: { message: 'Too many requests' } });
  }

  const { slug, frameworkKey } = req.query;
  const key = frameworkKeySchema.safeParse({ frameworkKey });
  const file =
    isPortalSlug(slug) && key.success
      ? await getPublicCertificate(slug, key.data.frameworkKey)
      : null;
  if (!file) {
    return res.status(404).json({ error: { message: 'Not found' } });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}`
  );
  return res.status(200).send(Buffer.from(file.data));
}
