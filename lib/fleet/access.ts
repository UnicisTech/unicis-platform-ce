import type { NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import {
  isAllowed,
  type Action,
  type Resource,
  type RoleType,
} from '@/lib/permissions';
import { getTeamEntitlement } from '@/lib/licensing/access';
import {
  evaluateAccess,
  resolveEntitlement,
  type AccessOperation,
} from '@/lib/licensing/policy';
import { FEATURE_TIER } from '@/lib/licensing/features';
import { hasRequiredPlan } from '@/lib/subscriptions';
import type { AssetAccess } from '@/types/asset-access';

// Internal Node implementation, shared by Next's server-only facade and tests.
export class AssetAccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: 'INVALID_REQUEST' | 'PERMISSION_DENIED' | 'LICENSE_REQUIRED'
  ) {
    super(
      code === 'LICENSE_REQUIRED'
        ? 'An Ultimate license is required for Asset Management changes.'
        : code === 'PERMISSION_DENIED'
          ? 'Insufficient team permissions.'
          : 'Invalid team identifier.'
    );
  }
}

export const sendAssetAccessError = (
  error: unknown,
  res: NextApiResponse
): boolean => {
  if (!(error instanceof AssetAccessError)) return false;
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.code === 'LICENSE_REQUIRED' && {
        requiredTier: FEATURE_TIER.assetManagement,
      }),
    },
  });
  return true;
};

export const requireAssetPermission = async (
  userId: string,
  teamId: string,
  resource: Resource,
  action: Action
) => {
  if (typeof teamId !== 'string' || !teamId || teamId.length > 256)
    throw new AssetAccessError(400, 'INVALID_REQUEST');
  const member = await prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId, userId } },
    select: { role: true },
  });
  if (!member || !isAllowed(member.role, resource, action))
    throw new AssetAccessError(403, 'PERMISSION_DENIED');
  return { teamId, role: member.role };
};

/** Authenticate first. GET credential issuance is execution, not a data read. */
export const requireAssetAccess = async (
  userId: string,
  teamId: string,
  resource: Resource = 'asset_dashboard',
  action: Action = 'read',
  operation: AccessOperation = 'execute'
) => {
  const membership = await requireAssetPermission(
    userId,
    teamId,
    resource,
    action
  );
  const entitlement =
    operation === 'read' || operation === 'basicExport'
      ? resolveEntitlement({ teamId })
      : await getTeamEntitlement(teamId);
  const decision = evaluateAccess({
    entitlement,
    membership,
    resource,
    action,
    operation,
    target: { kind: 'feature', name: 'assetManagement' },
  });
  if (!decision.allowed)
    throw new AssetAccessError(
      403,
      decision.reason === 'license-required'
        ? 'LICENSE_REQUIRED'
        : 'PERMISSION_DENIED'
    );
  return membership;
};

export const getAssetAccess = async (
  teamId: string,
  role: RoleType
): Promise<AssetAccess> => {
  const entitlement = await getTeamEntitlement(teamId);
  const licensed = hasRequiredPlan(
    entitlement.tier,
    FEATURE_TIER.assetManagement
  );
  return {
    teamId,
    tier: entitlement.tier,
    status: entitlement.status,
    canRead: isAllowed(role, 'asset_dashboard', 'read'),
    canReadSettings: isAllowed(role, 'asset_settings', 'read'),
    licensed,
    canWrite: licensed && isAllowed(role, 'asset_settings', 'update'),
    expiresAt:
      entitlement.expiresAtMs === undefined
        ? null
        : new Date(entitlement.expiresAtMs).toISOString(),
    graceUntil:
      entitlement.graceUntilMs === undefined
        ? null
        : new Date(entitlement.graceUntilMs).toISOString(),
  };
};
