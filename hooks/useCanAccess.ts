import type { Action, Resource } from '@/lib/permissions';

import usePermissions from './usePermissions';
import useAssetAccess from './useAssetAccess';

const useCanAccess = (slug?: string, refreshInterval?: number) => {
  const { permissions, isError, isLoading } = usePermissions(
    slug,
    refreshInterval
  );
  const { canWrite } = useAssetAccess(slug);

  const canAccess = (resource: Resource, actions: Action[]) => {
    // UI affordance only: direct Fleet calls remain a documented deferred path.
    // Navigation/data reads and explicit connection revocation stay available.
    const assetResource =
      resource.startsWith('team_fleet_') ||
      resource === 'asset_dashboard' ||
      resource === 'asset_settings';
    const permittedActions = actions.filter(
      (action) =>
        !assetResource ||
        action === 'read' ||
        (resource === 'team_fleet_connect' && action === 'delete') ||
        canWrite
    );
    return (permissions || []).some(
      (permission) =>
        permission.resource === resource &&
        permittedActions.length > 0 &&
        (permission.actions === '*' ||
          permission.actions.some((action) =>
            permittedActions.includes(action)
          ))
    );
  };

  return {
    isLoading,
    isError,
    canAccess,
  };
};

export default useCanAccess;
