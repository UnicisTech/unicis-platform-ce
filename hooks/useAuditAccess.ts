import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import useLicenseDeadline from '@/hooks/useLicenseDeadline';
import type { AuditAccess } from '@/types/audit-access';

const useAuditAccess = (teamId?: string, slug?: string) => {
  const { data, error, isLoading } = useSWR<{ data: AuditAccess }>(
    teamId && slug
      ? `/api/teams/${encodeURIComponent(slug)}/audit-access`
      : null,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const access =
    !error && data?.data?.teamId === teamId ? data?.data : undefined;
  const beforeDeadline = useLicenseDeadline(access);
  return {
    canRecord: beforeDeadline && access?.canRecord === true,
    isLoading,
    error,
  };
};

export default useAuditAccess;
