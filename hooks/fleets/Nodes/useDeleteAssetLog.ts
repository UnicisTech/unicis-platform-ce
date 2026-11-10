import { fleetAuthAPIHeaders } from '@/lib/common';
import { fleetV1 } from '@/lib/fleet/apiBase';
import { logError } from '@/lib/logger';

export const useDeleteAssetLog = () => {
  const deleteAssetLog = async (
    fleetTeamId: string,
    nodeId: string,
    logId: string
  ) => {
    try {
      const response = await fleetV1(
        `/manager/${fleetTeamId}/node/${nodeId}/delete/log/${logId}`,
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
      logError('Error deleting node log:', error);
    }
  };

  return deleteAssetLog;
};
