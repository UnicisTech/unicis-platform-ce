import { fleetAuthAPIHeaders } from '@/lib/common';
import { fleetV1 } from '@/lib/fleet/apiBase';
import { logError } from '@/lib/logger';

export const useUpdatePack = () => {
  const updatePack = async (fleetTeamId: string, data, packId: string) => {
    try {
      const response = await fleetV1(
        `/manager/${fleetTeamId}/pack/${packId}/update`,
        {
          method: 'PUT',
          headers: await fleetAuthAPIHeaders(),
          body: JSON.stringify(data),
        }
      );

      if (!response.ok) {
        await response.json();
      }

      return response.json();
    } catch (error) {
      // Optional: Handle or log the error more specifically here if needed
      logError('Error updating pack:', error);
    }
  };

  return updatePack;
};
