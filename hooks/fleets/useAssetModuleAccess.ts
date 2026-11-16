import useCanAccess from 'hooks/useCanAccess';
import { useVerifyFleetAsses } from '@/hooks/fleets/useVerifyFleetAsses';

/**
 * Authorized existing reads survive license loss. Fleet authentication is
 * still needed for remote data; writes have separate license/RBAC checks.
 */
export const useAssetModuleAccess = (slug: string) => {
  const { canAccess, isLoading: isPermissionsLoading } = useCanAccess(slug);
  const { access, isLoading: isAccessLoading } = useVerifyFleetAsses();

  const isFleetReady = !!access?.is_active && !access?.is_expired;
  const canShow = canAccess('asset_dashboard', ['read']);
  const isLoading = isPermissionsLoading || isAccessLoading;
  const isReady = canShow && isFleetReady;

  return { isReady, isLoading };
};
