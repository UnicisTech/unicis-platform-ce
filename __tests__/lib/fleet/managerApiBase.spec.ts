/** @jest-environment node */

import { fleetV1 } from '@/lib/fleet/apiBase';

describe('Fleet manager transport', () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFleetMode = process.env.NEXT_PUBLIC_FLEET_MODE;
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ queries: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  });

  afterEach(() => {
    mutableEnv.NODE_ENV = originalNodeEnv;
    mutableEnv.NEXT_PUBLIC_FLEET_MODE = originalFleetMode;
    global.fetch = originalFetch;
  });

  it('routes manager requests through the same-origin platform proxy', async () => {
    await fleetV1('/manager/team-1/results?limit=50&offset=100', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Unicis-Fleet-API-Authorization': 'UnicisBearer browser-token',
      },
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = (global.fetch as jest.Mock).mock.calls[0] as [
      string,
      RequestInit,
    ];
    const headers = new Headers(options.headers);

    expect(url).toBe(
      '/api/fleet/v1/manager/team-1/results?limit=50&offset=100'
    );
    expect(options.method).toBe('GET');
    expect(options.credentials).toBe('same-origin');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.has('Unicis-Fleet-API-Authorization')).toBe(false);
  });

  it('uses the server proxy for manager requests in mock mode', async () => {
    mutableEnv.NODE_ENV = 'development';
    mutableEnv.NEXT_PUBLIC_FLEET_MODE = 'mock';

    await fleetV1('/manager/team-1/nodes');

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fleet/v1/manager/team-1/nodes',
      expect.objectContaining({ credentials: 'same-origin' })
    );
  });

  it('never falls back to a direct Fleet URL for legacy calls', async () => {
    mutableEnv.NODE_ENV = 'development';
    mutableEnv.NEXT_PUBLIC_FLEET_MODE = 'mock';

    await fleetV1('/account/access', {
      method: 'POST',
      body: JSON.stringify({ password: 'password' }),
    });

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fleet/v1/account/access',
      expect.objectContaining({ credentials: 'same-origin' })
    );
  });
});
