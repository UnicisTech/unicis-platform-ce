import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import useLicenseDeadline from '@/hooks/useLicenseDeadline';
import type { AiAccess } from '@/types/ai-access';

const useAiAccess = (slug: string, teamId: string) => {
  const { data, error, isLoading, mutate } = useSWR<{ data: AiAccess }>(
    `/api/teams/${encodeURIComponent(slug)}/ai-access`,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const access =
    !error && data?.data?.teamId === teamId ? data.data : undefined;
  const beforeDeadline = useLicenseDeadline(access);
  return {
    access,
    canExecute: beforeDeadline && access?.canExecute === true,
    isLoading,
    error,
    refresh: () => mutate(),
  };
};

export default useAiAccess;
