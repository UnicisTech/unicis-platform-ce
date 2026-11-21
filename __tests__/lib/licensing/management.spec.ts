/** @jest-environment node */
import { Readable } from 'node:stream';
import type { NextApiRequest } from 'next';
import {
  createLicenseManagementHandlers,
  logLicenseManagement,
} from '@/lib/licensing/management';
import { createMockRes } from '../../helpers/mockReqRes';

const APP = 'https://platform.example.test';
const SECRET = 'TEST_ONLY_CANDIDATE_KEY';
const status = {
  teamId: 'team-a',
  hostingType: 'saas' as const,
  source: null,
  status: 'unverified' as const,
  effectiveTier: 'COMMUNITY' as const,
  licensedTier: null,
  expiresAt: null,
  licenseExpiresAt: null,
  verifiedAt: null,
  graceUntil: null,
  keyLast4: null,
  onlineEnabled: true,
};
const request = ({
  method = 'POST',
  body = JSON.stringify({ licenseKey: SECRET }),
  headers = {},
  query = { slug: 'team-a' },
}: {
  method?: string;
  body?: string | Buffer;
  headers?: Record<string, string | undefined>;
  query?: Record<string, string | string[] | undefined>;
} = {}) =>
  Object.assign(Readable.from([Buffer.from(body)]), {
    method,
    query,
    headers: {
      origin: APP,
      'content-type': 'application/json',
      'x-unicis-license-request': '1',
      'sec-fetch-site': 'same-origin',
      ...headers,
    },
  }) as unknown as NextApiRequest;

describe('team license management boundary', () => {
  const session = jest.fn();
  const membership = jest.fn();
  const audit = jest.fn();
  const runtime = {
    status: jest.fn(),
    activate: jest.fn(),
    refresh: jest.fn(),
    importOffline: jest.fn(),
  };
  const getRuntime = jest.fn(() => runtime);
  let handlers: ReturnType<typeof createLicenseManagementHandlers>;
  let clock: number;
  beforeEach(() => {
    jest.clearAllMocks();
    clock = 100000;
    session.mockResolvedValue({ user: { id: 'admin-a' } });
    membership.mockImplementation(async (_userId, slug) =>
      slug === 'team-a' ? { teamId: 'team-a', role: 'ADMIN' } : null
    );
    runtime.status.mockResolvedValue(status);
    runtime.activate.mockResolvedValue({ kind: 'updated' });
    runtime.refresh.mockResolvedValue({ kind: 'updated' });
    runtime.importOffline.mockResolvedValue({ kind: 'updated' });
    handlers = createLicenseManagementHandlers({
      getSession: session,
      findMembership: membership,
      getRuntime,
      appUrl: () => APP,
      audit,
      now: () => clock,
    });
  });
  const call = async (req = request(), recheck = false) => {
    const res = createMockRes();
    await (recheck ? handlers.recheck : handlers.license)(req, res);
    return res;
  };

  const offline = async (
    req = request({
      body: JSON.stringify({
        schemaVersion: 1,
        token: 'TEST_ONLY_OFFLINE_PROOF',
      }),
    })
  ) => {
    const res = createMockRes();
    await handlers.offline(req, res);
    return res;
  };
  it('imports a complete artifact using the authenticated team and no online request', async () => {
    const res = await offline();
    expect(res._getStatusCode()).toBe(200);
    expect(runtime.importOffline).toHaveBeenCalledWith(
      'team-a',
      'TEST_ONLY_OFFLINE_PROOF'
    );
    expect(runtime.activate).not.toHaveBeenCalled();
    expect(runtime.refresh).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith({
      action: 'offline',
      actorId: 'admin-a',
      teamId: 'team-a',
      result: 'UPDATED',
    });
  });
  it.each(['OWNER', 'MEMBER', 'AUDITOR'])(
    'refuses offline import by %s before parsing the file',
    async (role) => {
      membership.mockResolvedValue({ teamId: 'team-a', role });
      const req = request();
      expect((await offline(req))._getStatusCode()).toBe(403);
      expect(req.listenerCount('data')).toBe(0);
      expect(getRuntime).not.toHaveBeenCalled();
    }
  );
  it.each([
    ['GET', {}, 405],
    ['POST', { authorization: 'Bearer TEST_ONLY_KEY' }, 401],
    ['POST', { origin: 'https://foreign.example.test' }, 403],
    ['POST', { 'content-type': 'text/plain' }, 415],
    ['POST', { 'content-encoding': 'gzip' }, 415],
  ] as const)(
    'rejects an unsafe offline transport: %s %j',
    async (method, headers, status) => {
      expect(
        (await offline(request({ method, headers })))._getStatusCode()
      ).toBe(status);
      expect(runtime.importOffline).not.toHaveBeenCalled();
    }
  );
  it.each([
    '{}',
    '{"schemaVersion":2,"token":"proof"}',
    '{"schemaVersion":1,"token":"proof","tier":"ULTIMATE"}',
    '{"schemaVersion":1,"token":"first","token":"second"}',
    '{"schemaVersion":1,"token":""}',
  ])(
    'rejects an invalid artifact without invoking persistence: %s',
    async (body) => {
      expect((await offline(request({ body })))._getStatusCode()).toBe(400);
      expect(runtime.importOffline).not.toHaveBeenCalled();
    }
  );
  it('accepts offline files beyond the online-key body limit and caps total bytes at 32 KiB', async () => {
    const body = JSON.stringify({ schemaVersion: 1, token: 'p'.repeat(5000) });
    expect((await offline(request({ body })))._getStatusCode()).toBe(200);
    runtime.importOffline.mockClear();
    expect(
      (await offline(request({ body: 'x'.repeat(32769) })))._getStatusCode()
    ).toBe(413);
    expect(runtime.importOffline).not.toHaveBeenCalled();
  });
  it.each([
    ['invalid', 422, 'LICENSE_INVALID'],
    ['unsupported', 403, 'LICENSE_OFFLINE_UNSUPPORTED'],
    ['clock-error', 409, 'LICENSE_CLOCK_ERROR'],
    ['superseded', 409, 'LICENSE_CONFLICT'],
  ])('reports safe offline %s outcomes', async (kind, status, code) => {
    runtime.importOffline.mockResolvedValue({ kind });
    const res = await offline();
    expect(res._getStatusCode()).toBe(status);
    expect(res._getBody().error.code).toBe(code);
    expect(JSON.stringify(res._getBody())).not.toContain(
      'TEST_ONLY_OFFLINE_PROOF'
    );
  });
  it('shares the existing mutation budget between offline, activation and recheck', async () => {
    for (let i = 0; i < 5; i++)
      expect((await offline())._getStatusCode()).toBe(200);
    expect((await call())._getStatusCode()).toBe(429);
    expect((await call(request({ body: '{}' }), true))._getStatusCode()).toBe(
      429
    );
  });

  it('requires a session before membership, status, parsing or network work', async () => {
    session.mockResolvedValue(null);
    const req = request();
    const res = await call(req);
    expect(res._getStatusCode()).toBe(401);
    expect(membership).not.toHaveBeenCalled();
    expect(getRuntime).not.toHaveBeenCalled();
    expect(req.listenerCount('data')).toBe(0);
    expect(res._getHeaders()['Cache-Control']).toContain('no-store');
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ result: 'UNAUTHENTICATED' })
    );
  });
  it('refuses bearer authentication even if a session also exists', async () => {
    const res = await call(
      request({ headers: { authorization: 'Bearer TEST_ONLY_API_KEY' } })
    );
    expect(res._getStatusCode()).toBe(401);
    expect(session).not.toHaveBeenCalled();
    expect(getRuntime).not.toHaveBeenCalled();
  });
  it.each(['OWNER', 'MEMBER', 'AUDITOR', 'unknown'])(
    'refuses the %s role for both status and mutations',
    async (role) => {
      membership.mockResolvedValue({ teamId: 'team-a', role });
      for (const method of ['GET', 'POST']) {
        expect((await call(request({ method })))._getStatusCode()).toBe(403);
      }
      expect(getRuntime).not.toHaveBeenCalled();
    }
  );
  it('does not disclose or mutate another team', async () => {
    for (const method of ['GET', 'POST']) {
      const res = await call(request({ method, query: { slug: 'team-b' } }));
      expect(res._getStatusCode()).toBe(403);
      expect(res._getBody().data).toBeNull();
    }
    expect(getRuntime).not.toHaveBeenCalled();
  });
  it('reads Community status without a network check', async () => {
    const res = await call(
      request({ method: 'GET', headers: { origin: undefined } })
    );
    expect(res._getBody()).toEqual({ data: status, error: null });
    expect(runtime.status).toHaveBeenCalledWith('team-a');
    expect(runtime.activate).not.toHaveBeenCalled();
    expect(runtime.refresh).not.toHaveBeenCalled();
  });
  it.each([
    { origin: undefined },
    { origin: 'https://attacker.example' },
    { origin: 'null' },
    { 'x-unicis-license-request': undefined },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site' },
    {
      origin: 'https://attacker.example',
      host: 'attacker.example',
      'x-forwarded-host': 'attacker.example',
    },
  ])('rejects cross-origin or unprotected mutation: %j', async (headers) => {
    expect((await call(request({ headers })))._getStatusCode()).toBe(403);
    expect(getRuntime).not.toHaveBeenCalled();
  });
  it.each([
    '{}',
    'null',
    '[]',
    '{',
    JSON.stringify({ licenseKey: SECRET, teamId: 'team-b' }),
    JSON.stringify({ licenseKey: SECRET, tier: 'ULTIMATE' }),
    JSON.stringify({ licenseKey: '' }),
    JSON.stringify({ licenseKey: ' padded ' }),
    JSON.stringify({ licenseKey: 'x'.repeat(1025) }),
    JSON.stringify({ licenseKey: 'я'.repeat(513) }),
    `{"licenseKey":"${SECRET}","licens\\u0065Key":"other"}`,
    Buffer.from([0xff]),
  ])(
    'rejects malformed or caller-controlled claims without disclosure: %j',
    async (body) => {
      const res = await call(request({ body }));
      expect(res._getStatusCode()).toBe(400);
      expect(JSON.stringify(res._getBody())).not.toContain(SECRET);
      expect(getRuntime).not.toHaveBeenCalled();
    }
  );
  it.each([{ 'content-type': 'text/plain' }, { 'content-encoding': 'gzip' }])(
    'rejects unsupported media %j',
    async (headers) => {
      expect((await call(request({ headers })))._getStatusCode()).toBe(415);
      expect(getRuntime).not.toHaveBeenCalled();
    }
  );
  it('bounds both declared and chunked body sizes', async () => {
    for (const headers of [{ 'content-length': '5000' }, {}]) {
      const res = await call(request({ body: 'x'.repeat(5000), headers }));
      expect(res._getStatusCode()).toBe(413);
    }
    expect(getRuntime).not.toHaveBeenCalled();
  });
  it('uses only the membership team and key when activating', async () => {
    const req = request();
    const res = await call(req);
    expect(runtime.activate).toHaveBeenCalledWith('team-a', SECRET);
    expect(res._getStatusCode()).toBe(200);
    expect(req.body).toBeUndefined();
    expect(JSON.stringify(res._getBody())).not.toContain(SECRET);
    expect(JSON.stringify(audit.mock.calls)).not.toContain(SECRET);
  });
  it('rechecks only the stored key and rejects caller fields', async () => {
    expect((await call(request({ body: '{}' }), true))._getStatusCode()).toBe(
      200
    );
    expect(runtime.refresh).toHaveBeenCalledWith('team-a', true);
    runtime.refresh.mockClear();
    expect((await call(request(), true))._getStatusCode()).toBe(400);
    expect(runtime.refresh).not.toHaveBeenCalled();
  });
  it('shares the mutation budget across activation/recheck and resets after a minute', async () => {
    for (let i = 0; i < 5; i++)
      expect((await call())._getStatusCode()).toBe(200);
    const limited = await call(request({ body: '{}' }), true);
    expect(limited._getStatusCode()).toBe(429);
    expect(limited._getHeaders()['Retry-After']).toBe('60');
    expect(runtime.refresh).not.toHaveBeenCalled();
    expect((await call(request({ method: 'GET' })))._getStatusCode()).toBe(200);
    clock += 60000;
    expect((await call())._getStatusCode()).toBe(200);
  });
  it.each([
    [{ kind: 'denied', reason: 'BINDING_MISMATCH' }, 422, 'LICENSE_INVALID'],
    [{ kind: 'unavailable' }, 503, 'LICENSE_VERIFICATION_UNAVAILABLE'],
    [{ kind: 'disabled' }, 503, 'LICENSE_ONLINE_DISABLED'],
    [{ kind: 'skipped' }, 409, 'LICENSE_NOT_ONLINE'],
    [{ kind: 'busy' }, 409, 'LICENSE_BUSY'],
    [{ kind: 'superseded' }, 409, 'LICENSE_CONFLICT'],
  ])(
    'maps the outcome %j to a safe error',
    async (outcome, code, errorCode) => {
      runtime.activate.mockResolvedValue(outcome);
      const res = await call();
      expect(res._getStatusCode()).toBe(code);
      expect(res._getBody()).toMatchObject({
        data: null,
        error: { code: errorCode },
      });
      expect(runtime.status).not.toHaveBeenCalled();
    }
  );
  it('does not reflect internal exception details and tolerates a broken log sink', async () => {
    runtime.activate.mockRejectedValue(new Error(`database failure ${SECRET}`));
    audit.mockImplementationOnce(() => {
      throw new Error('logging unavailable');
    });
    const res = await call();
    expect(res._getStatusCode()).toBe(503);
    expect(JSON.stringify([res._getBody(), audit.mock.calls])).not.toContain(
      SECRET
    );
  });
  it('keeps a committed result when logging fails', async () => {
    audit.mockImplementationOnce(() => {
      throw new Error('logging unavailable');
    });
    expect((await call())._getStatusCode()).toBe(200);
  });
  it('rejects ambiguous slugs, query credentials and unsupported methods', async () => {
    for (const query of [
      { slug: ['team-a', 'team-b'] },
      { slug: 'team-a', licenseKey: SECRET },
    ]) {
      expect((await call(request({ query })))._getStatusCode()).toBe(400);
    }
    const res = await call(request({ method: 'DELETE' }));
    expect(res._getStatusCode()).toBe(405);
    expect(res._getHeaders().Allow).toBe('GET, POST');
    expect(
      (await call(request({ method: 'GET' }), true))._getStatusCode()
    ).toBe(405);
    expect(getRuntime).not.toHaveBeenCalled();
  });
  it('logs only explicitly selected lifecycle metadata', () => {
    const spy = jest.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const event = {
        action: 'activate' as const,
        actorId: 'admin-a',
        teamId: 'team-a',
        result: 'UPDATED' as const,
        licenseKey: SECRET,
      };
      logLicenseManagement(event);
      const log = JSON.parse(spy.mock.calls[0][0]);
      expect(Object.keys(log).sort()).toEqual(
        ['event', 'at', 'actorId', 'teamId', 'result'].sort()
      );
      expect(JSON.stringify(log)).not.toContain(SECRET);
    } finally {
      spy.mockRestore();
    }
  });
});
