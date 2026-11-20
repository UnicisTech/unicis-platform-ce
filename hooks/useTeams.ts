import fetcher from '@/lib/fetcher';
import useSWR, { mutate } from 'swr';
import type { ApiResponse } from 'types';
import type { TeamListItem } from '@/types/entitlement';

const useTeams = () => {
  const url = `/api/teams`;

  const { data, error, isLoading } = useSWR<ApiResponse<TeamListItem[]>>(
    url,
    fetcher,
    { refreshInterval: 30000 }
  );

  const mutateTeams = async () => {
    mutate(url);
  };

  return {
    isLoading,
    isError: error,
    teams: data?.data,
    mutateTeams,
  };
};

export default useTeams;
