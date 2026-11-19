/** @jest-environment node */

import type { NextApiRequest, NextApiResponse } from 'next';
import handler from '../../../../pages/api/fleet/[...path]';
import { getSession } from '../../../../lib/session';
import { prisma } from '../../../../lib/prisma';
import { isFleetMockEnabled } from '../../../../lib/fleet/mock/config';
import { handleFleetMockRequest } from '../../../../lib/fleet/mock/handler';
import { getTeamEntitlement } from '../../../../lib/licensing/access';
import { resolveEntitlement } from '../../../../lib/licensing/policy';

jest.mock('../../../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../../../lib/licensing/access', () => ({
  getTeamEntitlement: jest.fn(),
}));
jest.mock('../../../../lib/prisma', () => ({
  prisma: {
    teamMember: { findUnique: jest.fn() },
  },
}));
jest.mock('../../../../lib/fleet/mock/config', () => ({
  isFleetMockEnabled: jest.fn(),
}));
jest.mock('../../../../lib/fleet/mock/handler', () => ({
  handleFleetMockRequest: jest.fn(),
}));

const mockedMembership = prisma.teamMember.findUnique as jest.Mock;
const mockedSession = getSession as jest.Mock;
const mockedIsFleetMockEnabled = isFleetMockEnabled as jest.Mock;
const mockedFleetMock = handleFleetMockRequest as jest.Mock;

const createRequest = (
  path: string[],
  overrides: Partial<NextApiRequest> = {}
) =>
  ({
    method: 'GET',
    query: { path },
    body: {},
    cookies: {},
    headers: {},
    ...overrides,
  }) as NextApiRequest;

const createResponse = () => {
  const headers: Record<string, string | string[]> = {};
  const chunks: Buffer[] = [];
  let body: unknown;
  let statusCode = 200;
  let headersSent = false;

  const res: any = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      headersSent = true;
      return res;
    },
    setHeader(key: string, value: string | string[]) {
      headers[key.toLowerCase()] = value;
      return res;
    },
    write(payload: Uint8Array | string) {
      chunks.push(Buffer.from(payload));
      headersSent = true;
      return true;
    },
    end(payload?: Uint8Array | string) {
      if (payload !== undefined) chunks.push(Buffer.from(payload));
      headersSent = true;
      return res;
    },
    get headersSent() {
      return headersSent;
    },
    _getStatusCode: () => statusCode,
    _getHeaders: () => headers,
    _getBody: () => body ?? Buffer.concat(chunks).toString('utf8'),
  };

  return res as NextApiResponse & {
    _getStatusCode: () => number;
    _getHeaders: () => Record<string, string | string[]>;
    _getBody: () => any;
  };
};

describe('Fleet server proxy', () => {
  const originalFleetApiUrl = process.env.FLEET_API_URL;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    (getTeamEntitlement as jest.Mock).mockResolvedValue(
      resolveEntitlement({
        teamId: 'team-1',
        hostingType: 'saas',
        license: {
          status: 'verified',
          snapshot: {
            teamId: 'team-1',
            hostingType: 'saas',
            source: 'ONLINE',
            tier: 'ULTIMATE',
            verifiedAtMs: Date.now() - 1000,
            expiresAtMs: Date.now() + 3600000,
          },
        },
        onlinePolicy: { checkIntervalMs: 60000, gracePeriodMs: 3600000 },
      })
    );
    process.env.FLEET_API_URL = 'https://fleet.example.test';
    mockedSession.mockResolvedValue({ user: { id: 'user-1' } });
    mockedMembership.mockResolvedValue({ role: 'OWNER' });
    mockedIsFleetMockEnabled.mockReturnValue(false);
    global.fetch = jest.fn();
  });

  afterAll(() => {
    process.env.FLEET_API_URL = originalFleetApiUrl;
    global.fetch = originalFetch;
  });

  it('rejects requests without a platform session', async () => {
    mockedSession.mockResolvedValue(null);
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes']);
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(mockedMembership).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects endpoints outside the explicit proxy allowlist', async () => {
    const req = createRequest(['v1', 'account', 'access', 'extra'], {
      method: 'POST',
    });
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    expect(mockedMembership).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects users outside the target platform team', async () => {
    mockedMembership.mockResolvedValue(null);
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes']);
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('enforces platform role permissions', async () => {
    mockedMembership.mockResolvedValue({ role: 'MEMBER' });
    const req = createRequest(['v1', 'manager', 'team-1', 'queries']);
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('requires Fleet authentication outside mock mode', async () => {
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes']);
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('forwards authorized requests, query parameters, and Fleet status', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ nodes: [{ id: 'node-1' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes'], {
      query: {
        path: ['v1', 'manager', 'team-1', 'nodes'],
        page: '2',
        labels: ['active', 'macos'],
      },
      cookies: { 'unicis-fleet-access-token': 'fleet-token' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(global.fetch).toHaveBeenCalledWith(
      'https://fleet.example.test/api/v1/manager/team-1/nodes?page=2&labels=active&labels=macos',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'Unicis-Fleet-API-Authorization': 'UnicisBearer fleet-token',
        }),
      })
    );
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getBody())).toEqual({ nodes: [{ id: 'node-1' }] });
    expect(res._getHeaders()['cache-control']).toBe('no-store');
  });

  it('forwards JSON mutation bodies', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ id: 'query-1' }), { status: 201 })
    );
    const req = createRequest(['v1', 'manager', 'team-1', 'query', 'add'], {
      method: 'POST',
      body: { name: 'Processes', sql: 'select * from processes;' },
      cookies: { 'unicis-fleet-access-token': 'fleet-token' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(global.fetch).toHaveBeenCalledWith(
      'https://fleet.example.test/api/v1/manager/team-1/query/add',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          name: 'Processes',
          sql: 'select * from processes;',
        }),
      })
    );
    expect(res._getStatusCode()).toBe(201);
  });

  it('serves development mock responses on the server without a Fleet token', async () => {
    mockedIsFleetMockEnabled.mockReturnValue(true);
    mockedFleetMock.mockResolvedValue(
      new Response(JSON.stringify({ nodes: [] }), { status: 200 })
    );
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes']);
    const res = createResponse();

    await handler(req, res);

    expect(mockedFleetMock).toHaveBeenCalledWith(
      'v1',
      '/manager/team-1/nodes',
      expect.objectContaining({ method: 'GET' })
    );
    expect(global.fetch).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(200);
  });

  it('returns a controlled error when Fleet is not configured', async () => {
    delete process.env.FLEET_API_URL;
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes'], {
      cookies: { 'unicis-fleet-access-token': 'fleet-token' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(503);
    expect(res._getBody()).toEqual({
      error: { message: 'FLEET_NOT_CONFIGURED' },
    });
  });

  it('expires the HttpOnly token when Fleet rejects it', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ msg: 'Invalid or expired token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes'], {
      cookies: { 'unicis-fleet-access-token': 'expired-token' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(String(res._getHeaders()['set-cookie'])).toContain('HttpOnly');
    expect(String(res._getHeaders()['set-cookie'])).toContain('Max-Age=0');
  });

  it('returns 502 when the Fleet service cannot be reached', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('network down'));
    const req = createRequest(['v1', 'manager', 'team-1', 'nodes'], {
      cookies: { 'unicis-fleet-access-token': 'fleet-token' },
    });
    const res = createResponse();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(502);
    expect(res._getBody()).toEqual({
      error: { message: 'Fleet service is unavailable' },
    });
  });
});
