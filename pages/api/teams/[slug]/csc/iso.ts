import { setCscIso, getCscIso } from 'models/team';
import { ApiError } from '@/lib/errors';
import type { NextApiRequest, NextApiResponse } from 'next';
import { throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import { validateApiRequestBody } from '@/lib/api-validation';
import { cscIsoWriteRequestSchema, getTeamCscIso } from '@/lib/properties';
import {
  FrameworkAccessError,
  requireFrameworkSelection,
} from '@/lib/csc/access';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;

  switch (method) {
    case 'GET':
      return handleGET(req, res);
    case 'PUT':
      return handlePUT(req, res);
    default:
      res.setHeader('Allow', ['GET', 'DELETE', 'PUT']);
      res.status(405).json({
        data: null,
        error: { message: `Method ${method} Not Allowed` },
      });
  }
}

const handleGET = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team', 'read');

  const { slug } = req.query;

  const responce = await getCscIso({
    slug: slug as string,
  });

  return res.status(200).json({ data: { iso: responce }, error: null });
};

const handlePUT = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team', 'update');

  const body = validateApiRequestBody(cscIsoWriteRequestSchema, req.body, res);

  if (!body) {
    return;
  }

  const { iso } = body;
  try {
    await requireFrameworkSelection(
      teamMember,
      getTeamCscIso(teamMember.team.properties),
      iso
    );
    const response = await setCscIso({ slug: teamMember.team.slug, iso });
    return res.status(200).json({ data: { iso: response }, error: null });
  } catch (error) {
    if (error instanceof FrameworkAccessError) {
      return res.status(error.status).json({
        error: {
          message: error.message,
          code: error.code,
          framework: error.framework,
          requiredTier: error.requiredTier,
        },
      });
    }
    if (error instanceof ApiError)
      return res
        .status(error.status)
        .json({ error: { message: error.message } });
    throw error;
  }
};
