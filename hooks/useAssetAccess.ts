import { useRouter } from 'next/router';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import type { AssetAccess } from '@/types/asset-access';
import useLicenseDeadline from '@/hooks/useLicenseDeadline';

const useAssetAccess = (slug?: string) => {
  const { data, error, isLoading } = useSWR<{ data: AssetAccess }>(
    slug ? `/api/teams/${encodeURIComponent(slug)}/asset-access` : null,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const access = error ? undefined : data?.data;
  const beforeDeadline = useLicenseDeadline(access);
  const licensed = !!access?.licensed && beforeDeadline;
  return {
    access,
    licensed,
    canWrite: licensed && access?.canWrite === true,
    isLoading,
    error,
  };
};

export const useCurrentAssetAccess = (teamId?: string) => {
  const { query } = useRouter();
  const state = useAssetAccess(
    typeof query.slug === 'string' ? query.slug : undefined
  );
  const matches = !!teamId && state.access?.teamId === teamId;
  return {
    ...state,
    access: matches ? state.access : undefined,
    licensed: matches && state.licensed,
    canWrite: matches && state.canWrite,
  };
};

export default useAssetAccess;
