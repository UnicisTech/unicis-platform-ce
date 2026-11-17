import { platformFleet } from '@/lib/fleet/apiBase';
import { FleetTeamResponse } from '@/types';

import { useCallback } from 'react';

export const useCreateFleetTeam = () => {
  const createFleetTeam = useCallback(
    async (_name: string, id: string): Promise<FleetTeamResponse> => {
      const response = await platformFleet('/api/fleet/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teamId: id }),
      });

      if (!response.ok) {
        await response.json();
      }

      return response.json();
    },
    []
  );

  return createFleetTeam;
};
