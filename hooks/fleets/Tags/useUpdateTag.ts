import { fleetAuthAPIHeaders } from '@/lib/common';
import { fleetV1 } from '@/lib/fleet/apiBase';
import { logError } from '@/lib/logger';

export const useUpdateTag = () => {
  const updateTag = async (fleetTeamId: string, data, tagID) => {
    try {
      const response = await fleetV1(
        `/manager/${fleetTeamId}/tag/${tagID}/update`,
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
      logError('Error', error);
    }
  };

  return updateTag;
};
