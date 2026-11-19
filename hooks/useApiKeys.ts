import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import useLicenseDeadline from '@/hooks/useLicenseDeadline';
import type { ApiKeyListResponse } from '@/types/api-key-access';

const useApiKeys = (team: { id: string; slug: string }) => {
  const { data, error, isLoading, mutate } = useSWR<ApiKeyListResponse>(
    `/api/teams/${encodeURIComponent(team.slug)}/api-keys`,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const access =
    !error && data?.access?.teamId === team.id ? data.access : undefined;
  const beforeDeadline = useLicenseDeadline(access);
  return {
    apiKeys: access ? data?.data ?? [] : [],
    canCreate: beforeDeadline && access?.canCreate === true,
    canRevoke: access?.canRevoke === true,
    isLoading,
    error,
    mutate,
  };
};

export default useApiKeys;
