import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { sendFleetEnrollEmail } from '@/lib/email/sendFleetEnrollEmail';
import { getSession } from '@/lib/session';
import {
  requireAssetAccess,
  sendAssetAccessError,
} from '@/lib/asset-management';
import crypto from 'crypto';
import { fleetPathSegment } from '@/lib/fleet/path-segment';
import { logError } from '@/lib/logger';

type Body = {
  email?: string;
  teamId?: string;
  teamSlug?: string;
  teamName?: string;
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const generateTempPassword = () => {
  return crypto.randomBytes(12).toString('base64url');
};

const mapPlatformRoleToFleetRole = (
  role?: string
): 'member' | 'admin' | 'owner' => {
  if (role === 'OWNER') return 'owner';
  if (role === 'ADMIN') return 'admin';
  return 'member';
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const session = await getSession(req, res);
    const currentUserId = session?.user?.id;

    if (!currentUserId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const fleetBase = process.env.FLEET_API_URL;
    const fleetServiceToken = process.env.FLEET_SERVICE_TOKEN;

    if (!fleetBase) {
      logError('FLEET_API_URL not defined');
      return res.status(503).json({ error: 'FLEET_NOT_CONFIGURED' });
    }

    if (!fleetServiceToken) {
      logError('FLEET_SERVICE_TOKEN not defined');
      return res.status(503).json({ error: 'FLEET_SERVICE_TOKEN_MISSING' });
    }

    const { email, teamId, teamSlug, teamName } = (req.body ?? {}) as Body;

    if (!email) {
      return res.status(400).json({ error: 'email is required' });
    }

    if (!teamId && !teamSlug && !teamName) {
      return res.status(400).json({ error: 'team is required' });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'USER_NOT_FOUND' });
    }

    const team = await prisma.team.findFirst({
      where: teamId
        ? { id: teamId }
        : teamSlug
          ? { slug: teamSlug }
          : teamName
            ? { name: teamName }
            : undefined,
      select: { id: true, name: true, slug: true },
    });

    if (!team) {
      return res.status(404).json({ error: 'TEAM_NOT_FOUND' });
    }

    const currentUserMembership = await prisma.teamMember.findFirst({
      where: {
        teamId: team.id,
        userId: currentUserId,
        role: { in: ['OWNER', 'ADMIN'] },
      },
      select: { id: true },
    });

    if (!currentUserMembership) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    const targetMembership = await prisma.teamMember.findUnique({
      where: {
        teamId_userId: {
          teamId: team.id,
          userId: user.id,
        },
      },
      select: { role: true },
    });

    if (!targetMembership) {
      return res.status(404).json({ error: 'USER_NOT_TEAM_MEMBER' });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + ONE_DAY_MS);

    const existing = await prisma.fleetEnrollment.findUnique({
      where: {
        teamId_userId: {
          teamId: team.id,
          userId: user.id,
        },
      },
      select: { status: true, expiresAt: true },
    });

    if (existing?.status === 'COMPLETED') {
      return res.status(409).json({ error: 'ALREADY_ENROLLED' });
    }

    if (existing?.status === 'PENDING' && existing.expiresAt > now) {
      return res.status(409).json({
        error: 'ALREADY_SENT',
        expiresAt: existing.expiresAt,
      });
    }

    await requireAssetAccess(
      currentUserId,
      team.id,
      'team_fleet_connect',
      'create',
      'write'
    );

    const tempPassword = generateTempPassword();

    const createRes = await fetch(
      `${fleetBase}/api/v1/account/create-temporary`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fleetServiceToken}`,
        },
        body: JSON.stringify({
          id: user.id,
          email: user.email,
          firstname: user.name?.split(' ')[0] ?? 'User',
          lastname: user.name?.split(' ')[1] ?? '',
          password: tempPassword,
        }),
      }
    );

    if (!createRes.ok) {
      const text = await createRes.text();
      logError('Fleet create-temporary failed:', text);
      return res.status(500).json({ error: 'FLEET_CREATE_FAILED' });
    }

    const fleetRole = mapPlatformRoleToFleetRole(targetMembership.role);

    // The host comes from FLEET_API_URL; path identifiers go through fleetPathSegment.
    // bearer:disable javascript_lang_http_url_using_user_input
    const memberRes = await fetch(
      `${fleetBase}/api/v1/team/${fleetPathSegment(team.id)}/service/members`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fleetServiceToken}`,
        },
        body: JSON.stringify({
          user_id: user.id,
          role: fleetRole,
        }),
      }
    );

    if (!memberRes.ok) {
      const text = await memberRes.text();
      logError('Fleet add member failed:', text);
      return res.status(500).json({ error: 'FLEET_ADD_MEMBER_FAILED' });
    }

    // ---------- CREATE ENROLLMENT RECORD ----------

    const token = crypto.randomUUID();

    const enrollment = await prisma.fleetEnrollment.upsert({
      where: {
        teamId_userId: {
          teamId: team.id,
          userId: user.id,
        },
      },
      update: {
        token,
        sentAt: now,
        expiresAt,
        status: 'PENDING',
      },
      create: {
        teamId: team.id,
        userId: user.id,
        token,
        sentAt: now,
        expiresAt,
        status: 'PENDING',
      },
      select: { token: true, expiresAt: true, status: true },
    });

    await sendFleetEnrollEmail(
      user.email,
      team,
      enrollment.token,
      tempPassword
    );

    return res.status(200).json({
      success: true,
      status: enrollment.status,
      expiresAt: enrollment.expiresAt,
    });
  } catch (err) {
    if (sendAssetAccessError(err, res)) return;
    logError('Fleet enroll API error:', err);
    return res.status(500).json({ error: 'FAILED_TO_ENROLL' });
  }
}
