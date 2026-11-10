import { fleetAuthAPIHeaders } from '@/lib/common';
import { fleetV1 } from '@/lib/fleet/apiBase';
import { logError } from '@/lib/logger';

export const useDeleteQuery = () => {
  const deleteQuery = async (fleetTeamId: string, queryId: string) => {
    try {
      const response = await fleetV1(
        `/manager/${fleetTeamId}/query/${queryId}/delete`,
        {
          method: 'DELETE',
          headers: await fleetAuthAPIHeaders(),
        }
      );

      if (!response.ok) {
        await response.json();
      }

      return response.json();
    } catch (error) {
      // Optional: Handle or log the error more specifically here if needed
      logError('Error deleting query:', error);
    }
  };

  return deleteQuery;
};
