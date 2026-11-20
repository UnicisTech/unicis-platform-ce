import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import useLicenseDeadline from '@/hooks/useLicenseDeadline';
import { subscriptions } from '@/lib/subscriptions';
import type { FrameworkAccess } from '@/types/framework-access';
import type { ISO } from 'types/csc';

const useFrameworkAccess = (teamId?: string, slug?: string) => {
  const { data, error, isLoading } = useSWR<{ data: FrameworkAccess }>(
    teamId && slug
      ? `/api/teams/${encodeURIComponent(slug)}/framework-access`
      : null,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const access =
    !error && data?.data?.teamId === teamId ? data?.data : undefined;
  const beforeDeadline = useLicenseDeadline(access);
  // UI affordance only; callers still enforce RBAC. Missing/stale metadata
  // cannot grant paid access or remove the Community framework allocation.
  const availableFrameworks =
    beforeDeadline && access
      ? access.availableFrameworks
      : subscriptions.COMMUNITY.avaliableISO;
  return {
    availableFrameworks,
    canWriteFramework: (framework: ISO) =>
      availableFrameworks.includes(framework),
    isLoading,
    error,
  };
};

export default useFrameworkAccess;
