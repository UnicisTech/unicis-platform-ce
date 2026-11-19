import { platformFleet } from '@/lib/fleet/apiBase';

export const useOrderFleetSecret = () => {
  const orderFleetSecret = async (fleetTeamId: string) => {
    const response = await platformFleet('/api/fleet/secret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: fleetTeamId, action: 'order' }),
    });

    if (!response.ok) {
      await response.json();
    }

    return response.json();
  };

  return orderFleetSecret;
};
