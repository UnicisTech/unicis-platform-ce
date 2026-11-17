import { platformFleet } from '@/lib/fleet/apiBase';
import { FleetTeam } from '@/types/fleet';
import useSWR, { mutate } from 'swr';

export const useGetTeam = (teamId: string) => {
  const url = teamId
    ? `/api/fleet/team?teamId=${encodeURIComponent(teamId)}`
    : null;
  const { data, error, isLoading } = useSWR<FleetTeam>(
    url,
    async (endpoint: string) => {
      const response = await platformFleet(endpoint, { method: 'GET' });
      return response.json();
    }
  );

  const mutateTeam = async () => {
    mutate(url);
  };

  return {
    fleetTeam: data,
    isLoading: isLoading,
    isError: error,
    mutateTeam,
  };
};
