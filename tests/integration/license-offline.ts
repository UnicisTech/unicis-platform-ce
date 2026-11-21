import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { encode } from 'next-auth/jwt';
import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import env from '@/lib/env';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseStore } from '@/models/license';
import { observeLicenseClock } from '@/lib/licensing/clock';
import { createLicenseRuntime } from '@/lib/licensing/runtime';
import { createLicenseManagementHandlers } from '@/lib/licensing/management';
import { readLicenseRuntimeConfig } from '@/lib/licensing/config';
import { requireFrameworkWrite } from '@/lib/csc/access';
import { addTeamMemberWithQuota as addTeamMember } from '@/models/membership';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';

const databaseUrl = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !databaseUrl ||
  databaseUrl !== process.env.DATABASE_URL ||
  new URL(databaseUrl).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(databaseUrl).pathname)
) {
  throw new Error(
    'Offline tests require matching disposable local database URLs'
  );
}
type IssuerBundle = {
  verificationConfig: {
    issuer: string;
    accountId: string;
    publicKeys: Record<string, string>;
  };
  fixtures: {
    name: string;
    artifact: { schemaVersion: 1; token: string };
    context: { teamId: string; nowMs: number };
  }[];
};
const issuerBundle: IssuerBundle | undefined = process.env
  .LICENSEGATE_OFFLINE_FIXTURE_FILE
  ? JSON.parse(
      readFileSync(process.env.LICENSEGATE_OFFLINE_FIXTURE_FILE, 'utf8')
    )
  : undefined;
const fixture = signingFixture();
const trust = {
  ...fixture.config,
  ...issuerBundle?.verificationConfig,
  publicKeys: {
    ...issuerBundle?.verificationConfig.publicKeys,
    ...fixture.config.publicKeys,
  },
  clockToleranceSeconds: 1,
};
const encryptionKey = randomBytes(32).toString('base64');
const authSecret = randomBytes(32).toString('base64');
Object.assign(process.env, {
  DEPLOYMENT_MODE: 'selfhosted',
  LICENSEGATE_ALLOW_NETWORK: 'false',
  LICENSEGATE_ISSUER: trust.issuer,
  LICENSEGATE_USER_ID: trust.accountId,
  LICENSEGATE_PUBLIC_KEYS: JSON.stringify(trust.publicKeys),
  LICENSE_ENCRYPTION_KEY: encryptionKey,
  LICENSE_ENCRYPTION_KEY_ID: 'offline-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CLOCK_TOLERANCE_SECONDS: '1',
  NEXTAUTH_SECRET: authSecret,
  NEXTAUTH_URL: 'http://127.0.0.1',
});
for (const key of [
  'LICENSEGATE_BASE_URL',
  'LICENSE_CHECK_INTERVAL_MIN',
  'LICENSE_GRACE_HOURS',
  'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_METRICS_HEADERS',
  'OTEL_EXPORTER_OTLP_METRICS_PROTOCOL',
])
  delete process.env[key];
Object.assign(env.nextAuth, { secret: authSecret });
Object.assign(env, {
  authProviders: 'credentials',
  appUrl: 'http://127.0.0.1',
});
env.matomo.enabled = false;
env.svix.apiKey = '';
const verifier = createLicenseVerifier(trust);
const cipher = createLicenseCipher({
  activeKeyId: 'offline-test',
  keys: { 'offline-test': encryptionKey },
});
let logicalNow: number | undefined;
const now = () => logicalNow ?? Date.now();
const check = async (): Promise<never> =>
  assert.fail('Offline licensing must not call LicenseGate');
const makeRuntime = (hostingType: 'saas' | 'selfhosted' = 'selfhosted') =>
  createLicenseRuntime({
    config: { ...readLicenseRuntimeConfig(), hostingType },
    store: createLicenseStore({ verifier, cipher }),
    check,
    allowNetwork: () => false,
    now,
  });
let runtime = makeRuntime();
let handlers: ReturnType<typeof createLicenseManagementHandlers>;
let teamId: string, userId: string, cookie: string, origin: string;
const audits: unknown[] = [];
const extraUsers: string[] = [];
const realFetch = global.fetch;
let readTasks: typeof import('@/pages/api/teams/[slug]/tasks').default;
const server = createServer(async (req, res) => {
  const address = new URL(req.url || '/', origin);
  const match = address.pathname.match(
    /^\/api\/teams\/([^/]+)\/(license(?:\/offline|\/recheck)?|tasks)$/
  );
  const response = res as unknown as NextApiResponse;
  response.status = (status) => {
    res.statusCode = status;
    return response;
  };
  response.json = (data) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
    return response;
  };
  if (!match) return response.status(404).json({ error: 'Not Found' });
  const request = Object.assign(req, {
    query: { slug: decodeURIComponent(match[1]) },
    cookies: Object.fromEntries(
      (req.headers.cookie || '')
        .split(';')
        .filter(Boolean)
        .map((item) => item.trim().split('='))
    ),
  }) as unknown as NextApiRequest;
  try {
    if (match[2] === 'tasks') return await readTasks(request, response);
    const action = match[2].endsWith('/offline')
      ? handlers.offline
      : match[2].endsWith('/recheck')
        ? handlers.recheck
        : handlers.license;
    await action(request, response);
    assert.equal(
      request.body,
      undefined,
      'No proof in request-body monitoring state'
    );
  } catch {
    if (!res.writableEnded)
      response.status(500).json({ error: 'Test handler failed' });
  }
});
const request = async (
  body?: unknown,
  options: {
    headers?: Record<string, string>;
    method?: string;
    path?: string;
    raw?: string;
  } = {}
) => {
  const method = options.method ?? (body === undefined ? 'GET' : 'POST');
  const response = await realFetch(
    `${origin}/api/teams/${teamId}/${options.path ?? (method === 'GET' ? 'license' : 'license/offline')}`,
    {
      method,
      headers: {
        cookie,
        origin,
        'Content-Type': 'application/json',
        'X-Unicis-License-Request': '1',
        ...options.headers,
      },
      ...(method === 'POST' && { body: options.raw ?? JSON.stringify(body) }),
    }
  );
  return { status: response.status, json: await response.json() };
};
const artifact = (
  options: {
    tier?: 'PREMIUM' | 'ULTIMATE';
    revision?: number;
    lifetime?: number;
    teamId?: string;
    hostingType?: 'saas' | 'selfhosted';
  } = {}
) => {
  const time = Math.floor(now() / 1000);
  return {
    schemaVersion: 1,
    token: fixture.token(
      fixture.offline({
        iss: trust.issuer,
        accountId: trust.accountId,
        iat: time,
        exp: time + (options.lifetime ?? 3600),
        jti: randomUUID(),
        license: {
          ...fixture.license,
          id: teamId,
          teamId: options.teamId ?? teamId,
          hostingType: options.hostingType ?? 'selfhosted',
          tier: options.tier ?? 'PREMIUM',
          revision: options.revision ?? 1,
          expiresAt: time + 7200,
        },
      }),
      { header: { ...fixture.header, typ: 'unicis-license-offline+jwt' } }
    ),
  };
};
const stored = () =>
  prisma.teamLicense.findUniqueOrThrow({
    where: { teamId },
    select: {
      source: true,
      keyCiphertext: true,
      verifiedToken: true,
      verifiedAt: true,
      clockHighWaterAt: true,
      version: true,
      lastAuthoritativeStatus: true,
    },
  });
const onlineGrant = (revision = 1) => {
  const time = Math.floor(now() / 1000);
  const claims = fixture.online({
    iss: trust.issuer,
    accountId: trust.accountId,
    iat: time,
    exp: time + 3600,
    jti: randomUUID(),
    request: { teamId, hostingType: 'selfhosted' },
    license: {
      ...fixture.license,
      id: teamId,
      teamId,
      hostingType: 'selfhosted',
      revision,
      expiresAt: time + 3600,
    },
  });
  const result = verifier.verifyOnline(fixture.token(claims), {
    teamId,
    hostingType: 'selfhosted',
    licenseKey: TEST_KEY,
    nonce: claims.nonce,
    startedAtMs: now(),
    nowMs: now(),
  });
  assert.equal(result.kind, 'valid');
  return result.grant;
};
const createTeam = async () => {
  await prisma.team.create({
    data: {
      id: teamId,
      slug: teamId,
      name: 'Offline fixture',
      subscription: {
        create: {
          userEmail: `${userId}@offline.example.invalid`,
          plan: 'ULTIMATE',
          status: 'ACTIVE',
        },
      },
    },
  });
  await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
  await prisma.task.create({
    data: {
      teamId,
      authorId: userId,
      taskNumber: 1,
      title: 'Retained data',
      status: 'todo',
      description: '',
      properties: { 'csc_controls_iso-2022': ['retained-control'] },
    },
  });
};

describe('Offline file import, durable clock and disconnected paid access', () => {
  before(async () => {
    global.fetch = async () => {
      throw new Error('Unexpected outbound fetch in offline tests');
    };
    const { getSession } = await import('@/lib/session');
    readTasks = (await import('@/pages/api/teams/[slug]/tasks')).default;
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    origin = `http://127.0.0.1:${address.port}`;
    // A fresh per-test handler below resets only the process rate budget.
    const createHandlers = () =>
      createLicenseManagementHandlers({
        getSession,
        findMembership: (userId, slug) =>
          prisma.teamMember.findFirst({
            where: { userId, team: { slug } },
            select: { teamId: true, role: true },
          }),
        getRuntime: () => runtime,
        appUrl: () => origin,
        audit: (event) => audits.push(event),
        now,
      });
    resetHandlers = createHandlers;
  });
  let resetHandlers: () => ReturnType<typeof createLicenseManagementHandlers>;
  beforeEach(async () => {
    logicalNow = undefined;
    runtime = makeRuntime();
    handlers = resetHandlers();
    audits.length = 0;
    teamId = randomUUID();
    userId = randomUUID();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Offline admin',
        email: `${userId}@offline.example.invalid`,
      },
    });
    await createTeam();
    cookie = `next-auth.session-token=${await encode({ token: { sub: userId, email: `${userId}@offline.example.invalid` }, secret: authSecret })}`;
  });
  afterEach(async () => {
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({
      where: { id: { in: [userId, ...extraUsers.splice(0)] } },
    });
  });
  after(async () => {
    global.fetch = realFetch;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await globalThis.unicisLicenseClockPool?.end();
    globalThis.unicisLicenseClockPool = undefined;
    await prisma.$disconnect();
  });

  it('imports while network and all online settings are absent, using encrypted storage and canonical quotas', async () => {
    const file = artifact();
    const result = await request(file);
    assert.equal(result.status, 200);
    assert.equal(result.json.data.source, 'OFFLINE');
    assert.equal(result.json.data.effectiveTier, 'PREMIUM');
    assert.equal(result.json.data.onlineEnabled, false);
    const row = await stored();
    assert.equal(row.keyCiphertext, null);
    assert.notEqual(row.verifiedToken, file.token);
    assert.ok(row.clockHighWaterAt);
    assert.equal((await runtime.entitlement(teamId)).quotas.maxUsers, 150);
    const ordinary = await prisma.teamLicense.findUniqueOrThrow({
      where: { teamId },
    });
    for (const json of [
      JSON.stringify(ordinary),
      JSON.stringify(result.json),
      JSON.stringify(audits),
    ])
      assert.ok(!json.includes(file.token) && !json.includes(TEST_KEY));
    await requireFrameworkWrite({ teamId, role: 'ADMIN' }, 'iso-2022');
    await assert.rejects(
      requireFrameworkWrite({ teamId, role: 'ADMIN' }, 'soc2v2'),
      { code: 'LICENSE_REQUIRED' }
    );
  });
  for (const kind of [
    'signature',
    'unknown-key',
    'team',
    'hosting',
    'online-type',
  ] as const)
    it(`preserves the active proof after a bad ${kind} replacement`, async () => {
      assert.equal((await request(artifact())).status, 200);
      const before = await stored();
      let bad = artifact(
        kind === 'team'
          ? { teamId: 'other-team' }
          : kind === 'hosting'
            ? { hostingType: 'saas' }
            : {}
      );
      if (kind === 'signature')
        bad = { ...bad, token: bad.token.slice(0, -8) + 'AAAAAAAA' };
      if (kind === 'unknown-key') {
        const parts = bad.token.split('.');
        parts[0] = Buffer.from(
          JSON.stringify({
            ...fixture.header,
            typ: 'unicis-license-offline+jwt',
            kid: 'unknown-key',
          })
        ).toString('base64url');
        bad = { ...bad, token: parts.join('.') };
      }
      if (kind === 'online-type')
        bad = { ...bad, token: fixture.token(fixture.online()) };
      assert.equal((await request(bad)).status, 422);
      const after = await stored();
      assert.equal(after.verifiedToken, before.verifiedToken);
      assert.equal(after.version, before.version);
      assert.equal((await runtime.entitlement(teamId)).tier, 'PREMIUM');
    });
  it('requires actual ADMIN membership, session and same-origin protection', async () => {
    const file = artifact();
    assert.equal(
      (await request(file, { headers: { cookie: '' } })).status,
      401
    );
    assert.equal(
      (
        await request(file, {
          headers: { authorization: 'Bearer TEST_ONLY_KEY' },
        })
      ).status,
      401
    );
    for (const role of ['OWNER', 'MEMBER', 'AUDITOR'] as const) {
      await prisma.teamMember.updateMany({ where: { teamId }, data: { role } });
      assert.equal((await request(file)).status, 403);
    }
    await prisma.teamMember.updateMany({
      where: { teamId },
      data: { role: 'ADMIN' },
    });
    assert.equal(
      (
        await request(file, {
          headers: { origin: 'https://foreign.example.test' },
        })
      ).status,
      403
    );
    assert.equal(await prisma.teamLicense.count({ where: { teamId } }), 0);
  });
  it('rejects SaaS import before changing existing state', async () => {
    runtime = makeRuntime('saas');
    assert.equal((await request(artifact())).status, 403);
    assert.equal(await prisma.teamLicense.count({ where: { teamId } }), 0);
  });
  it('rejects duplicate JSON fields and oversized original bytes', async () => {
    assert.equal(
      (
        await request(
          {},
          { raw: '{"schemaVersion":1,"token":"first","token":"second"}' }
        )
      ).status,
      400
    );
    assert.equal((await request({}, { raw: 'x'.repeat(32769) })).status, 413);
    assert.equal(await prisma.teamLicense.count({ where: { teamId } }), 0);
  });
  it('keeps repeated import idempotent and offline proofs out of online refresh', async () => {
    const file = artifact();
    assert.equal((await request(file)).status, 200);
    const before = await stored();
    logicalNow = now() + 500;
    assert.equal((await request(file)).status, 200);
    const after = await stored();
    assert.equal(after.verifiedToken, before.verifiedToken);
    assert.equal(after.version, before.version);
    assert.deepEqual(after.verifiedAt, before.verifiedAt);
    const store = createLicenseStore({ verifier, cipher });
    assert.equal(
      (await store.listOnline()).some((row) => row.teamId === teamId),
      false
    );
    assert.equal(
      (
        await store.refreshOnline(teamId, 'selfhosted', check, {
          checkIntervalMs: 1,
          transactionTimeoutMs: 10000,
        })
      ).kind,
      'skipped'
    );
    runtime = makeRuntime();
    assert.equal((await runtime.entitlement(teamId)).tier, 'PREMIUM');
  });
  it('enforces file expiry without a worker or online grace, preserving data reads', async () => {
    const file = artifact({ lifetime: 3 });
    assert.equal((await request(file)).status, 200);
    const expires = (await request()).json.data.expiresAt;
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, Date.parse(expires) - Date.now() + 30))
    );
    assert.equal((await request()).json.data.status, 'expired');
    await assert.rejects(
      requireFrameworkWrite({ teamId, role: 'ADMIN' }, 'iso-2022'),
      { code: 'LICENSE_REQUIRED' }
    );
    const read = await request(undefined, { path: 'tasks' });
    assert.equal(read.status, 200);
    assert.deepEqual(read.json.data[0].properties['csc_controls_iso-2022'], [
      'retained-control',
    ]);
    assert.equal((await request(file)).status, 422);
  });
  it('retains time across restarts and blocks reimport during rollback, then recovers when corrected', async () => {
    assert.equal((await request(artifact())).status, 200);
    const base = now();
    logicalNow = base + 120000;
    assert.equal((await request()).json.data.status, 'verified');
    const highWater = (await stored()).clockHighWaterAt!.getTime();
    logicalNow = base;
    runtime = makeRuntime();
    assert.equal((await request()).json.data.status, 'clock-error');
    assert.equal((await request(artifact({ revision: 2 }))).status, 409);
    assert.equal((await stored()).clockHighWaterAt!.getTime(), highWater);
    logicalNow = highWater;
    assert.equal((await request()).json.data.status, 'verified');
  });
  it('does not revive expiry within tolerated skew or by importing a new file', async () => {
    const file = artifact({ lifetime: 3 });
    assert.equal((await request(file)).status, 200);
    logicalNow = Date.parse((await request()).json.data.expiresAt);
    assert.equal((await request()).json.data.status, 'expired');
    logicalNow -= 500;
    assert.equal((await request()).json.data.status, 'expired');
    assert.equal((await request(file)).status, 422);
  });
  it('commits the clock floor even when an enclosing quota transaction rolls back', async () => {
    assert.equal((await request(artifact())).status, 200);
    const base = now();
    logicalNow = base + 200000;
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        assert.equal((await runtime.entitlement(teamId, tx)).tier, 'PREMIUM');
        throw new Error('Simulated quota mutation rejection');
      }),
      /Simulated quota/
    );
    assert.equal((await stored()).clockHighWaterAt!.getTime(), logicalNow);
    logicalNow = base;
    runtime = makeRuntime();
    assert.equal((await request()).json.data.status, 'clock-error');
  });
  it('keeps concurrent clock observations monotonic', async () => {
    assert.equal((await request(artifact())).status, 200);
    const base = now();
    const store = createLicenseStore({ verifier, cipher });
    await Promise.all(
      [base + 5000, base + 3000, base + 10000, base + 2000].map((time) =>
        store.getState(teamId, 'selfhosted', undefined, time)
      )
    );
    assert.equal((await stored()).clockHighWaterAt!.getTime(), base + 10000);
  });
  it('preserves the revision floor across restart and permits a renewed file', async () => {
    assert.equal(
      (await request(artifact({ revision: 2, tier: 'ULTIMATE' }))).status,
      200
    );
    const before = await stored();
    runtime = makeRuntime();
    assert.equal((await request(artifact({ revision: 1 }))).status, 422);
    assert.equal((await stored()).verifiedToken, before.verifiedToken);
    assert.equal((await request(artifact({ revision: 3 }))).status, 200);
    assert.equal((await request()).json.data.effectiveTier, 'PREMIUM');
  });
  it('does not reactivate a known revoked license using an older offline file', async () => {
    const file = artifact();
    assert.equal((await request(file)).status, 200);
    await prisma.teamLicense.update({
      where: { teamId },
      data: { lastAuthoritativeStatus: 'REVOKED' },
    });
    assert.equal((await request(artifact())).status, 422);
    assert.equal((await request(artifact({ revision: 2 }))).status, 200);
  });

  it('retains the clock floor when explicitly replacing offline with online state', async () => {
    assert.equal((await request(artifact())).status, 200);
    const base = now();
    logicalNow = base + 120000;
    assert.equal((await request()).json.data.status, 'verified');
    const floor = (await stored()).clockHighWaterAt!.getTime();
    const store = createLicenseStore({ verifier, cipher });
    await store.save({ teamId, grant: onlineGrant(2), licenseKey: TEST_KEY });
    assert.equal((await stored()).source, 'ONLINE');
    assert.equal((await stored()).clockHighWaterAt!.getTime(), floor);
    logicalNow = base;
    assert.equal((await request(artifact({ revision: 3 }))).status, 409);
    assert.equal((await stored()).source, 'ONLINE');
  });
  it('does not let an in-flight online refresh overwrite an offline import', async () => {
    const store = createLicenseStore({ verifier, cipher });
    await store.save({ teamId, grant: onlineGrant(), licenseKey: TEST_KEY });
    const nextGrant = onlineGrant(3);
    let release!: () => void;
    let began!: () => void;
    const entered = new Promise<void>((resolve) => {
      began = resolve;
    });
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = store.refreshOnline(
      teamId,
      'selfhosted',
      async () => {
        began();
        await wait;
        return { kind: 'valid', grant: nextGrant };
      },
      { checkIntervalMs: 1, transactionTimeoutMs: 10000, force: true, now }
    );
    await entered;
    try {
      assert.equal(
        (await request(artifact({ revision: 2, tier: 'ULTIMATE' }))).status,
        200
      );
    } finally {
      release();
    }
    assert.equal((await pending).kind, 'superseded');
    assert.equal((await stored()).source, 'OFFLINE');
    assert.equal((await request()).json.data.effectiveTier, 'ULTIMATE');
  });

  it('enforces real membership quotas from offline state and preserves existing members after loss', async () => {
    assert.equal((await request(artifact())).status, 200);
    for (let index = 0; index < 11; index++) extraUsers.push(randomUUID());
    await prisma.user.createMany({
      data: extraUsers.map((id) => ({
        id,
        name: 'Quota fixture',
        email: `${id}@offline.example.invalid`,
      })),
    });
    await prisma.teamMember.createMany({
      data: extraUsers
        .slice(0, 9)
        .map((userId) => ({ teamId, userId, role: 'MEMBER' as const })),
    });
    await addTeamMember(teamId, extraUsers[9], 'MEMBER');
    assert.equal(await prisma.teamMember.count({ where: { teamId } }), 11);
    // A later trusted observation crosses expiry; the real quota resolver must
    // see the durable floor even though its own transaction will reject growth.
    logicalNow = Date.parse((await request()).json.data.expiresAt);
    assert.equal((await request()).json.data.status, 'expired');
    await assert.rejects(addTeamMember(teamId, extraUsers[10], 'MEMBER'), {
      code: 'TEAM_QUOTA_EXCEEDED',
    });
    assert.equal(await prisma.teamMember.count({ where: { teamId } }), 11);
    assert.equal((await stored()).clockHighWaterAt!.getTime(), logicalNow);
  });

  it('records expiry crossed during storage I/O before a tolerated rollback', async () => {
    const file = artifact({ lifetime: 3 });
    assert.equal((await request(file)).status, 200);
    const expiresAt = Date.parse((await request()).json.data.expiresAt);
    logicalNow = expiresAt - 500;
    let delayed = true;
    const store = createLicenseStore({
      verifier,
      cipher,
      observeClock: async (...args) => {
        if (delayed) {
          delayed = false;
          logicalNow = expiresAt + 1;
        }
        return observeLicenseClock(...args);
      },
    });
    runtime = createLicenseRuntime({
      config: readLicenseRuntimeConfig(),
      store,
      check,
      allowNetwork: () => false,
      now,
    });
    assert.equal((await request()).json.data.status, 'expired');
    assert.ok((await stored()).clockHighWaterAt!.getTime() >= expiresAt);
    logicalNow = expiresAt - 500;
    runtime = makeRuntime();
    assert.equal((await request()).json.data.status, 'expired');
  });

  for (const issued of issuerBundle?.fixtures ?? [])
    it(`imports the actual issuer artifact: ${issued.name}`, async () => {
      await prisma.team.delete({ where: { id: teamId } });
      teamId = issued.context.teamId;
      await createTeam();
      logicalNow = issued.context.nowMs;
      const result = await request(issued.artifact);
      assert.equal(result.status, 200);
      const claims = JSON.parse(
        Buffer.from(issued.artifact.token.split('.')[1], 'base64url').toString()
      );
      assert.equal(result.json.data.effectiveTier, claims.license.tier);
      assert.equal(Date.parse(result.json.data.expiresAt), claims.exp * 1000);
      assert.equal(
        Date.parse(result.json.data.licenseExpiresAt),
        claims.license.expiresAt * 1000
      );
      assert.equal((await stored()).keyCiphertext, null);
      assert.ok(!JSON.stringify(result.json).includes(issued.artifact.token));
    });
  if (!issuerBundle)
    it(
      'actual issuer artifact transfer (set LICENSEGATE_OFFLINE_FIXTURE_FILE)',
      { skip: true },
      () => {}
    );
});
