import type { NextApiRequest, NextApiResponse } from 'next';
import { getSession } from '@/lib/session';
import { extractBearerToken, verifyApiKey } from '@/lib/api-key-auth';
import { isAllowed, type Action } from '@/lib/permissions';
import { ApiError } from '@/lib/errors';
import env from '@/lib/env';
import { ApiKeyLicenseError, getApiKeyMembership } from './access';

/** Preserve session and existing scoped Bearer auth; neither grants a plan. */
export const authorizeApiKeyManagement = async (
  req: NextApiRequest,
  res: NextApiResponse,
  action: Action
) => {
  if (!env.teamFeatures.apiKey) throw new ApiError(404, 'Not Found');
  const slug = req.query.slug;
  if (typeof slug !== 'string' || !slug || slug.length > 256)
    throw new ApiError(400, 'Invalid team slug');
  const token = extractBearerToken(req);
  let member;
  if (token !== null) {
    const { apiKey, admin } = await verifyApiKey(token, slug);
    member = { teamId: apiKey.teamId, role: admin.role };
  } else {
    const session = await getSession(req, res);
    if (!session?.user?.id) throw new ApiError(401, 'Unauthorized');
    member = await getApiKeyMembership(session.user.id, slug);
  }
  if (!member || !isAllowed(member.role, 'team_api_key', action))
    throw new ApiError(403, 'Insufficient team permissions');
  return member;
};

export const sendApiKeyError = (error: unknown, res: NextApiResponse) => {
  if (error instanceof ApiKeyLicenseError)
    return res.status(403).json({
      error: {
        code: error.code,
        requiredTier: error.requiredTier,
        message: error.message,
      },
    });
  if (error instanceof ApiError)
    return res.status(error.status).json({ error: { message: error.message } });
  return res
    .status(503)
    .json({ error: { message: 'errors.somethingWentWrong' } });
};
