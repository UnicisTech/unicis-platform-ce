import { isFleetMockEnabled } from './mock/config';
import { notifyFleetAuthExpired } from './cookies';

export type FleetApiError = Error & { status?: number };

const getFleetErrorMessage = async (response: Response) => {
  const fallback = `HTTP error! status: ${response.status}`;

  try {
    const error = await response.clone().json();

    return (
      (typeof error?.error === 'string'
        ? error.error
        : error?.error?.message) ||
      error?.message ||
      error?.msg ||
      error?.info ||
      fallback
    );
  } catch {
    try {
      return (await response.clone().text()) || fallback;
    } catch {
      return fallback;
    }
  }
};

const assertFleetResponse = async (
  response: Response,
  notifyOnUnauthorized = true
) => {
  if (response.ok) return;

  if (response.status === 401 && notifyOnUnauthorized) {
    notifyFleetAuthExpired();
  }

  throw Object.assign(new Error(await getFleetErrorMessage(response)), {
    name: 'FleetApiError',
    status: response.status,
  });
};

const withoutFleetAuthorization = (headers?: HeadersInit) => {
  const proxyHeaders = new Headers(headers);
  proxyHeaders.delete('Unicis-Fleet-API-Authorization');
  return proxyHeaders;
};

const fleetRequest = async (
  version: 'v1' | 'v2',
  endpoint: string,
  options?: RequestInit
): Promise<Response> => {
  const response = await fetch(`/api/fleet/${version}${endpoint}`, {
    ...options,
    headers: withoutFleetAuthorization(options?.headers),
    credentials: 'same-origin',
  });

  await assertFleetResponse(response);
  return response;
};

export const fleetV1 = async (
  endpoint: string,
  options?: RequestInit
): Promise<Response> => fleetRequest('v1', endpoint, options);

export const fleetV2 = async (
  endpoint: string,
  options?: RequestInit
): Promise<Response> => fleetRequest('v2', endpoint, options);

export const platformFleet = async (
  endpoint: string,
  options?: RequestInit
): Promise<Response> => {
  if (!/^\/api\/fleet(?:\/|$)/.test(endpoint)) {
    throw new Error(
      `platformFleet only accepts /api/fleet endpoints: ${endpoint}`
    );
  }

  const response = isFleetMockEnabled()
    ? await import('./mock/handler').then(
        ({ handleFleetPlatformMockRequest }) =>
          handleFleetPlatformMockRequest(endpoint, options)
      )
    : await fetch(endpoint, options);

  await assertFleetResponse(response, endpoint !== '/api/fleet/access');
  return response;
};
