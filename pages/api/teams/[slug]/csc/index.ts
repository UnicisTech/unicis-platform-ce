import { setCscStatus } from 'models/team';
import type { NextApiRequest, NextApiResponse } from 'next';
import { throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import { validateApiRequestBody } from '@/lib/api-validation';
import { cscStatusWriteRequestSchema } from '@/lib/properties';
import { FrameworkAccessError, requireFrameworkWrite } from '@/lib/csc/access';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;

  switch (method) {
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

const handlePUT = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'task', 'update');

  const body = validateApiRequestBody(
    cscStatusWriteRequestSchema,
    req.body,
    res
  );

  if (!body) {
    return;
  }

  const { control, value, framework } = body;

  try {
    await requireFrameworkWrite(teamMember, framework);
  } catch (error) {
    if (!(error instanceof FrameworkAccessError)) throw error;
    return res.status(error.status).json({
      error: {
        message: error.message,
        code: error.code,
        framework: error.framework,
        requiredTier: error.requiredTier,
      },
    });
  }

  const statuses = await setCscStatus({
    slug: teamMember.team.slug,
    control,
    value,
    framework,
  });

  return res.status(200).json({ data: { statuses }, error: null });
};
