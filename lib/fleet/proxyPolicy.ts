import type { Action, Resource, RoleType } from '@/lib/permissions';
import { isAllowed } from '@/lib/permissions';
import type { AccessOperation } from '@/lib/licensing/policy';

export interface FleetProxyPolicy {
  action: Action;
  operation: AccessOperation;
  endpoint: string;
  resource: Resource;
  teamId: string;
  version: 'v1';
}

interface ManagerRoutePolicy {
  action: Action;
  operation?: AccessOperation;
  methods: string[];
  pattern: RegExp;
  resource: Resource;
}

const managerRoutePolicies: ManagerRoutePolicy[] = [
  {
    pattern:
      /^nodes(?:\/(?:active|inactive)(?:\/\d+(?:\/\d+)?)?|\/\d+(?:\/\d+)?)?$/,
    methods: ['GET'],
    resource: 'team_fleet_node',
    action: 'read',
  },
  {
    pattern:
      /^node\/[^/]+(?:\/(?:activity|config|logs(?:\/\d+)?|distributed\/result\/[^/]+))?$/,
    methods: ['GET'],
    resource: 'team_fleet_node',
    action: 'read',
  },
  {
    pattern: /^node\/[^/]+\/tags$/,
    methods: ['POST'],
    resource: 'team_fleet_node',
    action: 'update',
  },
  {
    pattern: /^node\/[^/]+\/delete(?:\/(?:log|result)\/[^/]+)?$/,
    methods: ['DELETE'],
    resource: 'team_fleet_node',
    action: 'delete',
  },
  {
    pattern: /^queries$/,
    methods: ['GET'],
    resource: 'team_fleet_query',
    action: 'read',
  },
  {
    pattern: /^query\/[^/]+$/,
    methods: ['GET'],
    resource: 'team_fleet_query',
    action: 'read',
  },
  {
    pattern: /^query\/add$/,
    methods: ['POST'],
    resource: 'team_fleet_query',
    action: 'create',
  },
  {
    pattern: /^query\/[^/]+\/update$/,
    methods: ['PUT'],
    resource: 'team_fleet_query',
    action: 'update',
  },
  {
    pattern: /^query\/[^/]+\/delete$/,
    methods: ['DELETE'],
    resource: 'team_fleet_query',
    action: 'delete',
  },
  {
    pattern: /^queries\/distributed$/,
    methods: ['GET'],
    resource: 'team_fleet_query',
    action: 'read',
  },
  {
    pattern:
      /^queries\/distributed\/results\/[^/]+(?:\/(?:new|pending|complete|failed|\d+))?(?:\/\d+)?$/,
    methods: ['GET'],
    resource: 'team_fleet_query',
    action: 'read',
  },
  {
    pattern: /^queries\/distributed\/add$/,
    methods: ['POST'],
    resource: 'team_fleet_query',
    action: 'create',
    operation: 'execute',
  },
  {
    pattern: /^queries\/distributed\/delete\/[^/]+$/,
    methods: ['DELETE'],
    resource: 'team_fleet_query',
    action: 'delete',
  },
  {
    pattern: /^queries\/distributed\/[^/]+\/results\/delete\/[^/]+$/,
    methods: ['DELETE'],
    resource: 'team_fleet_query',
    action: 'delete',
  },
  {
    pattern: /^packs$/,
    methods: ['GET'],
    resource: 'team_fleet_pack',
    action: 'read',
  },
  {
    pattern: /^pack\/[^/]+$/,
    methods: ['GET'],
    resource: 'team_fleet_pack',
    action: 'read',
  },
  {
    pattern: /^pack\/add$/,
    methods: ['POST'],
    resource: 'team_fleet_pack',
    action: 'create',
  },
  {
    pattern: /^pack\/[^/]+\/update$/,
    methods: ['PUT'],
    resource: 'team_fleet_pack',
    action: 'update',
  },
  {
    pattern: /^pack\/[^/]+\/delete$/,
    methods: ['DELETE'],
    resource: 'team_fleet_pack',
    action: 'delete',
  },
  {
    pattern: /^tags$/,
    methods: ['GET'],
    resource: 'team_fleet_tag',
    action: 'read',
  },
  {
    pattern: /^tag\/[^/]+$/,
    methods: ['GET'],
    resource: 'team_fleet_tag',
    action: 'read',
  },
  {
    pattern: /^tag\/add$/,
    methods: ['POST'],
    resource: 'team_fleet_tag',
    action: 'create',
  },
  {
    pattern: /^tag\/[^/]+\/update$/,
    methods: ['PUT'],
    resource: 'team_fleet_tag',
    action: 'update',
  },
  {
    pattern: /^tag\/[^/]+\/delete$/,
    methods: ['DELETE'],
    resource: 'team_fleet_tag',
    action: 'delete',
  },
  {
    pattern: /^analysis\/(?:query|tasks|auditor-stats)$/,
    methods: ['GET'],
    resource: 'asset_dashboard',
    action: 'read',
  },
  {
    pattern: /^results(?:\/summary)?$/,
    methods: ['GET'],
    resource: 'asset_dashboard',
    action: 'read',
  },
];

const isSafePathSegment = (segment: string) =>
  Boolean(segment) &&
  segment !== '.' &&
  segment !== '..' &&
  !segment.includes('/') &&
  !segment.includes('\\');

export const resolveFleetProxyPolicy = (
  path: string[],
  requestMethod?: string
): FleetProxyPolicy | null => {
  const method = requestMethod?.toUpperCase();

  if (
    !method ||
    path.length < 4 ||
    path.some((segment) => !isSafePathSegment(segment)) ||
    path[0] !== 'v1' ||
    path[1] !== 'manager'
  ) {
    return null;
  }

  const teamId = path[2];
  const managerPath = path.slice(3).join('/');
  const policy = managerRoutePolicies.find(
    ({ methods, pattern }) =>
      methods.includes(method) && pattern.test(managerPath)
  );

  if (!policy) return null;

  return {
    action: policy.action,
    operation:
      policy.operation ?? (policy.action === 'read' ? 'read' : 'write'),
    endpoint: `/${path
      .slice(1)
      .map((segment) => encodeURIComponent(segment))
      .join('/')}`,
    resource: policy.resource,
    teamId,
    version: 'v1',
  };
};

export const roleCanAccessFleetRoute = (
  role: RoleType,
  policy: Pick<FleetProxyPolicy, 'action' | 'resource'>
) => isAllowed(role, policy.resource, policy.action);
