import { fleetAuthAPIHeaders } from '@/lib/common';
import { fleetV1 } from '@/lib/fleet/apiBase';
import { logError } from '@/lib/logger';

export const useCreateTag = () => {
  const createTag = async (fleetTeamId: string, data) => {
    try {
      const response = await fleetV1(`/manager/${fleetTeamId}/tag/add`, {
        method: 'POST',
        headers: await fleetAuthAPIHeaders(),
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        await response.json();
      }

      return response.json();
    } catch (error) {
      // Optional: Handle or log the error more specifically here if needed
      logError('Error creating tag:', error);
    }
  };

  return createTag;
};
