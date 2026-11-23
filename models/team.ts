import { prisma } from '@/lib/prisma';
import { getCscStatusesProp } from '@/lib/csc';
import type { CscStatus } from '@/lib/csc/csc-statuses';
import frameworks from '@/lib/csc/frameworks';
import { getSession } from '@/lib/session';
import { findOrCreateApp } from '@/lib/svix';
import { Role } from '@/generated/client';
import type { NextApiRequest, NextApiResponse } from 'next';
import type { CscStatusesMap, ISO } from 'types';
import { addSubscription } from './subscription';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import {
  getTeamCscIso,
  getTeamCscStatuses,
  parseTeamProperties,
  setTeamProperty,
  cscIsoWriteRequestSchema,
} from '@/lib/properties';
import { updateTeamPropertiesBySlug } from 'models/properties';
import { addTeamMemberWithQuota } from 'models/membership';
import { runTeamQuotaMutation } from '@/lib/licensing/quotas';
import { assertFrameworkSelectionForTeam } from '@/lib/csc/access';
import { ApiError } from '@/lib/errors';
import { logError } from '@/lib/logger';

export const createTeam = async (param: {
  userEmail: string;
  userId: string;
  name: string;
  slug: string;
}) => {
  const { userId, userEmail, name, slug } = param;

  const team = await prisma.team.create({
    data: {
      name,
      slug,
    },
  });

  await addTeamMember(team.id, userId, Role.ADMIN);

  await addSubscription(team.id, userEmail);

  await findOrCreateApp(team.name, team.id);

  return team;
};

export const getTeam = async (key: { id: string } | { slug: string }) => {
  return await prisma.team.findUniqueOrThrow({
    where: key,
    include: {
      subscription: {
        include: {
          payments: true, // Include payments within the subscription
        },
      },
    },
  });
};

export const deleteTeam = async (key: { id: string } | { slug: string }) => {
  return await prisma.team.delete({
    where: key,
  });
};

export const addTeamMember = async (
  teamId: string,
  userId: string,
  role: Role
) => {
  return addTeamMemberWithQuota(teamId, userId, role);
};

export const removeTeamMember = async (teamId: string, userId: string) => {
  return await prisma.teamMember.delete({
    where: {
      teamId_userId: {
        teamId,
        userId,
      },
    },
  });
};

export const getTeams = async (userId: string) => {
  return await prisma.team.findMany({
    where: {
      members: {
        some: {
          userId,
        },
      },
    },
    include: {
      _count: {
        select: { members: true },
      },
      subscription: true,
    },
  });
};

export const getOwnedTeams = async (userId: string) => {
  return await prisma.team.findMany({
    where: {
      members: {
        some: {
          userId,
          role: Role.OWNER,
        },
      },
    },
    include: {
      _count: {
        select: { members: true },
      },
    },
  });
};

// Check if the user is a member of the team
export async function isTeamMember(userId: string, teamId: string) {
  const teamMember = await prisma.teamMember.findFirstOrThrow({
    where: {
      userId,
      teamId,
    },
  });

  return (
    teamMember.role === Role.MEMBER ||
    teamMember.role === Role.OWNER ||
    teamMember.role === Role.ADMIN
  );
}

export async function getTeamRoles(userId: string) {
  const teamRoles = await prisma.teamMember.findMany({
    where: {
      userId,
    },
    select: {
      teamId: true,
      role: true,
    },
  });

  return teamRoles;
}

// Check if the user is an admin or owner of the team
export async function isTeamAdmin(userId: string, teamId: string) {
  const teamMember = await prisma.teamMember.findFirstOrThrow({
    where: {
      userId,
      teamId,
    },
  });

  return teamMember.role === Role.ADMIN || teamMember.role === Role.OWNER;
}

export const getTeamMembers = async (teamSlug: string) => {
  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    select: { id: true },
  });

  if (!team) return [];

  const members = await prisma.teamMember.findMany({
    where: { teamId: team.id },
    orderBy: { createdAt: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          fleetEnrollments: {
            where: { teamId: team.id },
            orderBy: { sentAt: 'desc' },
            take: 1,
            select: {
              status: true,
              sentAt: true,
              expiresAt: true,
            },
          },
        },
      },
    },
  });

  return members;
};

export const updateTeam = async (slug: string, data: any) => {
  return await prisma.team.update({
    where: {
      slug,
    },
    data: data,
  });
};

export const isTeamExists = async (condition: any) => {
  return await prisma.team.count({
    where: {
      OR: condition,
    },
  });
};

// Check if the current user has access to the team
// Should be used in API routes to check if the user has access to the team
// Supports both session-based auth and Bearer token (API key) auth
export const throwIfNoTeamAccess = async (
  req: NextApiRequest,
  res: NextApiResponse
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : null;

  if (bearerToken) {
    const { verifyApiKey } = await import('@/lib/api-key-auth');

    try {
      const slug = req.query.slug as string;
      const { apiKey, admin } = await verifyApiKey(bearerToken, slug);

      // Load team with subscription to match the shape returned by getTeamMember
      const teamWithSub = await prisma.team.findUniqueOrThrow({
        where: { id: apiKey.teamId },
        include: { subscription: true },
      });

      return {
        // Satisfy the TeamMember type shape used by throwIfNotAllowed
        id: admin.id,
        teamId: apiKey.teamId,
        userId: admin.userId,
        role: Role.ADMIN,
        createdAt: admin.createdAt,
        updatedAt: admin.updatedAt,
        team: teamWithSub,
        user: {
          id: admin.user.id,
          name: admin.user.name || 'API Key',
          email: admin.user.email || '',
          roles: [{ teamId: apiKey.teamId, role: Role.ADMIN }],
        },
      };
    } catch (error: any) {
      const status = error.status || 401;
      const message = error.message || 'Invalid API key';
      res.status(status).json({ error: { message } });
      throw error;
    }
  }

  // Fall back to session-based auth
  const session = await getSession(req, res);

  if (!session) {
    throw new ApiError(401, 'Unauthorized');
  }

  const teamMember = await getTeamMember(
    session.user.id,
    req.query.slug as string
  ).catch((error: unknown) => {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2025'
    ) {
      throw new ApiError(403, 'You do not have access to this team');
    }
    throw error;
  });

  if (!teamMember) {
    throw new ApiError(403, 'You do not have access to this team');
  }

  return {
    ...teamMember,
    user: {
      ...session.user,
    },
  };
};

// Get the current user's team member object
export const getTeamMember = async (userId: string, slug: string) => {
  const teamMember = await prisma.teamMember.findFirstOrThrow({
    where: {
      userId,
      team: {
        slug,
      },
      role: {
        in: ['ADMIN', 'MEMBER', 'OWNER', 'AUDITOR'],
      },
    },
    include: {
      team: {
        include: {
          subscription: true,
        },
      },
    },
  });

  return teamMember;
};

export const countTeamMembers = async ({ where }) => {
  return await prisma.teamMember.count({
    where,
  });
};

export const incrementTaskIndex = async (teamId: string) => {
  try {
    await prisma.team.update({
      where: { id: teamId },
      data: { taskIndex: { increment: 1 } },
    });
  } catch (error) {
    logError('Unexpected error', error);
  }
};
//TODO: should delete
export const getTeamPropertiesBySlug = async (slug: string) => {
  const team = await prisma.team.findUnique({
    where: {
      slug: slug,
    },
    select: {
      properties: true,
    },
  });

  return team?.properties;
};

/** Reads never initialize persisted paid framework data. */
export const getCscStatusesBySlugAndIso = async (slug: string, iso: ISO) => {
  const team = await prisma.team.findUniqueOrThrow({
    where: { slug },
    select: { properties: true },
  });
  const properties = parseTeamProperties(team.properties).properties;
  const existingStatuses = properties[getCscStatusesProp(iso)];

  const initial: CscStatusesMap = {};
  frameworks[iso].controls.forEach((control) => {
    initial[control.id] = 'unknown';
  });
  return { ...initial, ...existingStatuses };
};

export const setCscStatus = async ({
  slug,
  control,
  value,
  framework,
}: {
  slug: string;
  control: string;
  value: CscStatus;
  framework: ISO;
}) => {
  return updateTeamPropertiesBySlug({
    slug,
    mutate: (properties) => {
      const cscStatusesProp = getCscStatusesProp(framework);
      const cscStatuses = {
        ...getTeamCscStatuses(properties, framework),
        [control]: value,
      };

      return {
        properties: setTeamProperty(properties, cscStatusesProp, cscStatuses),
        result: cscStatuses,
      };
    },
  });
};

export const getCscIso = async ({ slug }: { slug: string }): Promise<ISO[]> => {
  const team = await prisma.team.findUniqueOrThrow({
    where: { slug },
    select: { properties: true },
  });
  const currentIso = getTeamCscIso(team.properties);
  return currentIso.length ? currentIso : ['mvsp'];
};

export const setCscIso = async ({
  slug,
  iso,
}: {
  slug: string;
  iso: ISO[];
}) => {
  if (!cscIsoWriteRequestSchema.safeParse({ iso }).success)
    throw new ApiError(400, 'Invalid framework selection.');
  const shouldTrackFirstSelection = await runTeamQuotaMutation(async (tx) => {
    const team = await tx.team.findUniqueOrThrow({
      where: { slug },
      select: { id: true, properties: true },
    });
    const currentIso = getTeamCscIso(team.properties);
    await assertFrameworkSelectionForTeam(team.id, currentIso, iso, tx);
    await tx.team.update({
      where: { id: team.id },
      data: { properties: setTeamProperty(team.properties, 'csc_iso', iso) },
    });
    return !currentIso.length && iso.length > 0;
  });

  // Activation funnel: a team's first explicit framework selection, as
  // opposed to the implicit, non-persisted 'mvsp' default in getCscIso().
  if (shouldTrackFirstSelection) {
    trackServerEvent(MatomoEvent.FirstFrameworkSelected);
  }

  return iso;
};
