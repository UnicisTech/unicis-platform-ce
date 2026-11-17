import { defaultHeaders } from '@/lib/common';
import { platformFleet } from '@/lib/fleet/apiBase';
import { useCallback } from 'react';

export interface FleetLoginResponse {
  message?: string;
  fleet_access: {
    is_active: boolean;
    expiration_date: string | null;
  };
  is_temporary_password?: boolean;
}

export const useAccessFleetAccount = () => {
  const accessFleetAccount = useCallback(
    async (password: string): Promise<FleetLoginResponse> => {
      const response = await platformFleet('/api/fleet/access', {
        method: 'POST',
        headers: defaultHeaders,
        body: JSON.stringify({ password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error?.message || 'Fleet login failed');
      }

      return data;
    },
    []
  );

  return accessFleetAccount;
};
