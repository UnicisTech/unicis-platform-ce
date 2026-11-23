import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { NextApiRequest, NextApiResponse } from 'next';
import { createMcpServer } from '../src/server.js';
import { apiGet, ApiRequestError } from '../src/services/api.js';
import { prisma } from '@/lib/prisma';
import env from '@/lib/env';
import { hashApiKey } from '@/models/apiKey';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { getCscControls } from '@/lib/properties';
import { signingFixture, TEST_KEY } from '../../../__tests__/helpers/licensing';

const databaseUrl = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !databaseUrl ||
  databaseUrl !== process.env.DATABASE_URL ||
  new URL(databaseUrl).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(databaseUrl).pathname)
)
  throw new Error('MCP tests require matching disposable local database URLs');

const fixture = signingFixture();
const encryptionKey = randomBytes(32).toString('base64');
Object.assign(process.env, {
  DEPLOYMENT_MODE: 'saas',
  LICENSEGATE_ALLOW_NETWORK: 'false',
  LICENSEGATE_BASE_URL: fixture.config.issuer,
  LICENSEGATE_ISSUER: fixture.config.issuer,
  LICENSEGATE_USER_ID: fixture.config.accountId,
  LICENSEGATE_PUBLIC_KEYS: JSON.stringify(fixture.config.publicKeys),
  LICENSE_ENCRYPTION_KEY: encryptionKey,
  LICENSE_ENCRYPTION_KEY_ID: 'mcp-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
env.teamFeatures.apiKey = true;
env.matomo.enabled = false;
env.svix.apiKey = '';
for (const key of [
  'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_METRICS_HEADERS',
  'OTEL_EXPORTER_OTLP_METRICS_PROTOCOL',
])
  delete process.env[key];
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'mcp-test',
    keys: { 'mcp-test': encryptionKey },
  }),
});
const bearer = 'TEST_ONLY_MCP_BEARER';
let teamId: string, userId: string, otherTeamId: string, origin: string;
let fleetDeletes = 0;
const requests: { method?: string; path: string }[] = [];
type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;
let handlers: Record<string, Handler>;
let jobs: typeof import('@/workers/tasks');
const realFetch = global.fetch;
const http = createServer(async (req, res) => {
  const address = new URL(req.url || '/', origin);
  requests.push({ method: req.method, path: address.pathname });
  if (address.pathname.startsWith('/api/v1/team/')) {
    assert.equal(req.headers.authorization, 'Bearer TEST_ONLY_FLEET_SERVICE');
    assert.equal(req.method, 'DELETE');
    fleetDeletes++;
    res.end('{}');
    return;
  }
  if (address.pathname === '/test/unavailable') {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: { message: `PRIVATE_UPSTREAM_DETAIL ${bearer}` },
      })
    );
    return;
  }
  if (address.pathname === '/test/redirect') {
    res.writeHead(302, { Location: `/api/teams/${teamId}/api-keys` });
    res.end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const request = Object.assign(req, {
    body: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {},
    cookies: {},
    query: Object.fromEntries(address.searchParams),
  }) as NextApiRequest;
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
  try {
    const match = address.pathname.match(/^\/api\/teams\/([^/]+)\/(.+)$/);
    if (!match)
      return response.status(404).json({ error: { message: 'Not Found' } });
    request.query.slug = decodeURIComponent(match[1]);
    let route = match[2];
    if (/^csc\/.+/.test(route)) {
      request.query.iso = route.slice(4);
      route = 'csc/read';
    }
    const task = route.match(/^tasks\/(\d+)(?:\/(.+))?$/);
    if (task) {
      request.query.taskNumber = task[1];
      route = `tasks/item${task[2] ? `/${task[2]}` : ''}`;
    }
    const handler = handlers[route];
    if (!handler)
      return response.status(404).json({ error: { message: 'Not Found' } });
    await handler(request, response);
  } catch {
    if (!res.writableEnded)
      response.status(500).json({ error: { message: 'Test handler failed' } });
  }
});
const mcp = createMcpServer();
const client = new Client({ name: 'licensing-test', version: '1' });
const call = (name: string, args: Record<string, unknown> = {}) =>
  client.callTool({ name, arguments: { slug: teamId, ...args } });
const structured = (result: Awaited<ReturnType<typeof call>>) => {
  assert.ok(
    result.structuredContent && typeof result.structuredContent === 'object'
  );
  return result.structuredContent as Record<string, unknown>;
};
const status = (framework = 'iso-2022') =>
  call('unicis_update_csc_status', {
    framework,
    controlId: 'existing-control',
    status: 'planned',
  });
const controls = () =>
  call('unicis_update_task_controls', {
    taskNumber: 1,
    ISO: 'iso-2022',
    controls: ['existing-control'],
    operation: 'add',
  });
const createKey = () =>
  call('unicis_create_api_key', { name: 'Issued by MCP' });
const signed = async (
  tier: 'PREMIUM' | 'ULTIMATE',
  lifetime = 3600,
  revision = 1,
  boundTeamId = teamId
) => {
  const now = Date.now(),
    seconds = Math.floor(now / 1000);
  const claims = fixture.online({
    iat: seconds,
    exp: seconds + lifetime,
    jti: randomUUID(),
    request: { teamId: boundTeamId, hostingType: 'saas' },
    license: {
      ...fixture.license,
      id: boundTeamId,
      teamId: boundTeamId,
      tier,
      revision,
      expiresAt: seconds + lifetime,
    },
  });
  const result = verifier.verifyOnline(fixture.token(claims), {
    teamId: boundTeamId,
    hostingType: 'saas',
    licenseKey: TEST_KEY,
    nonce: claims.nonce,
    startedAtMs: now,
    nowMs: now,
  });
  assert.equal(result.kind, 'valid');
  await store.save({
    teamId: boundTeamId,
    grant: result.grant,
    licenseKey: TEST_KEY,
  });
  return (seconds + lifetime) * 1000;
};
const revoke = async () => {
  const now = Date.now(),
    seconds = Math.floor(now / 1000);
  const claims = fixture.online({
    iat: seconds,
    exp: seconds + 60,
    jti: randomUUID(),
    request: { teamId, hostingType: 'saas' },
    result: 'NOT_ACTIVE',
    license: null,
  });
  const denial = verifier.verifyOnline(fixture.token(claims), {
    teamId,
    hostingType: 'saas',
    licenseKey: TEST_KEY,
    nonce: claims.nonce,
    startedAtMs: now,
    nowMs: now,
  });
  assert.equal(denial.kind, 'denied');
  await store.refreshOnline(teamId, 'saas', async () => denial, {
    checkIntervalMs: 60000,
    transactionTimeoutMs: 10000,
    force: true,
  });
};
const taskRow = () =>
  prisma.task.findFirstOrThrow({ where: { teamId, taskNumber: 1 } });
const denied = (result: Awaited<ReturnType<typeof call>>) => {
  assert.equal(result.isError, true);
  const text = JSON.stringify(result.content);
  assert.match(text, /LICENSE_REQUIRED/);
  assert.match(text, /PREMIUM|ULTIMATE/);
  assert.ok(!text.includes(bearer) && !text.includes(TEST_KEY));
};

describe('Actual MCP protocol, Bearer APIs, signed storage and worker boundaries', () => {
  before(async () => {
    global.fetch = async (input, options) => {
      const target = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      );
      assert.equal(
        target.origin,
        origin,
        'No external request is permitted in MCP tests'
      );
      return realFetch(input, options);
    };
    handlers = {
      csc: (await import('@/pages/api/teams/[slug]/csc')).default,
      'csc/read': (await import('@/pages/api/teams/[slug]/csc/[iso]')).default,
      'api-keys': (await import('@/pages/api/teams/[slug]/api-keys')).default,
      tasks: (await import('@/pages/api/teams/[slug]/tasks')).default,
      'tasks/item': (
        await import('@/pages/api/teams/[slug]/tasks/[taskNumber]')
      ).default,
      'tasks/item/csc': (
        await import('@/pages/api/teams/[slug]/tasks/[taskNumber]/csc')
      ).default,
      'tasks/item/comments': (
        await import('@/pages/api/teams/[slug]/tasks/[taskNumber]/comments')
      ).default,
    };
    jobs = await import('@/workers/tasks');
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const address = http.address();
    assert.ok(address && typeof address === 'object');
    origin = `http://127.0.0.1:${address.port}`;
    Object.assign(process.env, {
      API_BASE_URL: origin,
      API_BEARER_TOKEN: bearer,
      FLEET_API_URL: origin,
      FLEET_SERVICE_TOKEN: 'TEST_ONLY_FLEET_SERVICE',
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await mcp.connect(serverTransport);
    await client.connect(clientTransport);
  });
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    otherTeamId = randomUUID();
    requests.length = 0;
    fleetDeletes = 0;
    const email = `${userId}@mcp.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable MCP admin', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable MCP team',
        subscription: {
          create: { userEmail: email, plan: 'ULTIMATE', status: 'ACTIVE' },
        },
      },
    });
    await prisma.team.create({
      data: {
        id: otherTeamId,
        slug: otherTeamId,
        name: 'Other disposable MCP team',
      },
    });
    await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
    await prisma.apiKey.create({
      data: {
        teamId,
        name: 'Existing MCP credential',
        hashedKey: hashApiKey(bearer),
      },
    });
    await prisma.task.create({
      data: {
        teamId,
        authorId: userId,
        taskNumber: 1,
        title: 'Base task',
        status: 'todo',
        description: '',
        properties: { custom: 'retained', csc_controls_iso2022: [] },
      },
    });
    await prisma.team.update({ where: { id: teamId }, data: { taskIndex: 2 } });
    await prisma.fleetConnection.create({
      data: { teamId, status: 'CONNECTED' },
    });
  });
  afterEach(async () => {
    await prisma.team.deleteMany({
      where: { id: { in: [teamId, otherTeamId] } },
    });
    await prisma.user.deleteMany({ where: { id: userId } });
  });
  after(async () => {
    global.fetch = realFetch;
    await client.close();
    await mcp.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
    await prisma.$disconnect();
  });

  it('registers both tool sets and keeps base task listing available', async () => {
    const { tools } = await client.listTools();
    const names = new Set(tools.map((tool) => tool.name));
    assert.equal(names.size, 51);
    assert.ok(names.has('unicis_create_api_key'));
    assert.ok(names.has('unicis_create_incident'));
    assert.ok(names.has('unicis_list_documents'));
    assert.equal((await call('unicis_list_tasks')).isError, undefined);
  });
  it('denies every paid MCP mutation despite active Ultimate billing and an existing valid key', async () => {
    for (const mutate of [status, controls, createKey]) denied(await mutate());
    assert.deepEqual(
      getCscControls((await taskRow()).properties, 'iso-2022'),
      []
    );
    assert.equal(await prisma.apiKey.count({ where: { teamId } }), 1);
    assert.deepEqual(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } }))
        .properties,
      {}
    );
  });
  it('allows licensed writes and returns actual statuses and the one-time API credential', async () => {
    await signed('PREMIUM');
    const written = await status();
    assert.equal(written.isError, undefined);
    assert.equal(structured(written).status, 'planned');
    assert.equal((await controls()).isError, undefined);
    const read = await call('unicis_get_csc_statuses', {
      framework: 'iso-2022',
    });
    assert.equal(
      (structured(read).statuses as Record<string, string>)['existing-control'],
      'planned'
    );
    const created = await createKey();
    const raw = structured(created).apiKey;
    assert.equal(typeof raw, 'string');
    assert.ok(
      await prisma.apiKey.findUnique({
        where: { hashedKey: hashApiKey(raw as string) },
      })
    );
    const listed = await call('unicis_list_api_keys');
    assert.ok(!JSON.stringify(listed).includes(raw as string));
    assert.ok(!JSON.stringify(listed).includes(hashApiKey(raw as string)));
  });
  it('uses the current tier on each call and resumes after same-key renewal', async () => {
    await signed('PREMIUM');
    denied(await status('soc2v2'));
    await signed('ULTIMATE', 3600, 2);
    assert.equal((await status('soc2v2')).isError, undefined);
    await revoke();
    denied(await controls());
    assert.equal(
      (await call('unicis_get_csc_statuses', { framework: 'soc2v2' })).isError,
      undefined
    );
    await signed('PREMIUM', 3600, 3);
    assert.equal((await controls()).isError, undefined);
  });
  it('enforces expiry without refresh/restarting MCP and preserves history/base operations', async () => {
    const expiry = await signed('PREMIUM', 3);
    assert.equal((await controls()).isError, undefined);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    for (const mutate of [status, controls, createKey]) denied(await mutate());
    const tasks = await call('unicis_list_tasks');
    assert.equal(tasks.isError, undefined);
    assert.deepEqual(getCscControls((await taskRow()).properties, 'iso-2022'), [
      'existing-control',
    ]);
    for (const tool of [
      'unicis_get_ropa',
      'unicis_get_tia',
      'unicis_get_pia',
      'unicis_get_risk',
      'unicis_list_risks',
    ])
      assert.equal(
        (
          await call(tool, {
            ...(tool === 'unicis_list_risks' ? {} : { taskNumber: 1 }),
          })
        ).isError,
        undefined
      );
    assert.equal(
      (
        await call('unicis_add_comment', {
          taskNumber: 1,
          text: 'Base comment',
        })
      ).isError,
      undefined
    );
  });
  it('creates base tasks with a real task number but rejects combined controls before any write', async () => {
    const created = await call('unicis_create_task', {
      title: 'Created through MCP',
    });
    assert.equal(created.isError, undefined);
    assert.equal(structured(created).taskNumber, 2);
    const count = await prisma.task.count({ where: { teamId } });
    const unsupported = await call('unicis_create_task', {
      title: 'Must not create',
      controls: ['iso-2022-a-5-1'],
    });
    assert.equal(unsupported.isError, true);
    assert.match(
      JSON.stringify(unsupported.content),
      /unicis_update_task_controls/
    );
    assert.equal(await prisma.task.count({ where: { teamId } }), count);
  });
  it('rejects another team before mutation even if that target has a license', async () => {
    await signed('ULTIMATE', 3600, 1, otherTeamId);
    for (const name of ['unicis_list_tasks', 'unicis_create_api_key']) {
      const result = await call(name, {
        slug: otherTeamId,
        ...(name.endsWith('api_key') ? { name: 'Wrong team' } : {}),
      });
      assert.equal(result.isError, true);
      assert.match(JSON.stringify(result.content), /Unauthorized/);
    }
    assert.equal(
      await prisma.apiKey.count({ where: { teamId: otherTeamId } }),
      0
    );
  });
  it('rechecks the current administrator context and deployment disable switch', async () => {
    await signed('ULTIMATE');
    await prisma.teamMember.updateMany({
      where: { teamId },
      data: { role: 'MEMBER' },
    });
    assert.equal((await createKey()).isError, true);
    await prisma.teamMember.updateMany({
      where: { teamId },
      data: { role: 'ADMIN' },
    });
    env.teamFeatures.apiKey = false;
    try {
      assert.equal((await controls()).isError, true);
    } finally {
      env.teamFeatures.apiKey = true;
    }
    assert.equal(await prisma.apiKey.count({ where: { teamId } }), 1);
  });
  it('never grants paid work from tampered stored claims', async () => {
    await signed('ULTIMATE');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'tampered-proof' },
    });
    for (const mutate of [status, controls, createKey]) denied(await mutate());
    assert.equal((await call('unicis_list_tasks')).isError, undefined);
  });
  it('does not disclose upstream exception/config data or follow redirects/retry mutations', async () => {
    await assert.rejects(
      apiGet('/test/unavailable'),
      (error: unknown) =>
        error instanceof ApiRequestError &&
        error.status === 503 &&
        !error.message.includes(bearer) &&
        !error.message.includes('PRIVATE_')
    );
    const before = requests.length;
    await assert.rejects(apiGet('/test/redirect'), {
      message: 'Platform API unavailable. Retry later.',
    });
    assert.equal(requests.length, before + 1);
  });
  it('keeps due notifications idempotent and does not disconnect/delete connected Fleet on license loss', async () => {
    await signed('PREMIUM');
    await revoke();
    await prisma.task.updateMany({
      where: { teamId },
      data: { duedate: new Date() },
    });
    for (let i = 0; i < 2; i++)
      await jobs.taskList['task-due-check']!({}, {} as never);
    assert.equal(
      await prisma.notification.count({ where: { teamId, type: 'TASK_DUE' } }),
      1
    );
    await jobs.taskList['fleet-retention-cleanup']!({}, {} as never);
    assert.equal(fleetDeletes, 0);
    const connection = await prisma.fleetConnection.findUniqueOrThrow({
      where: { teamId },
    });
    assert.equal(connection.status, 'CONNECTED');
    assert.equal(connection.deleteAfter, null);
  });
  it('runs already-due base recurrence once after license loss, without copying paid properties', async () => {
    await signed('PREMIUM');
    await controls();
    await revoke();
    const startAt = new Date(Date.now() - 1000);
    const recurrence = await prisma.taskRecurrence.create({
      data: {
        teamId,
        authorId: userId,
        title: 'Base recurring task',
        description: '',
        unit: 'DAY',
        interval: 1,
        startAt,
        nextRunAt: startAt,
      },
    });
    for (let i = 0; i < 2; i++)
      await jobs.taskList['task-recurrence-generate']!(
        { tier: 'ULTIMATE', properties: { csc_controls_iso2022: ['paid'] } },
        {} as never
      );
    const rows = await prisma.task.findMany({
      where: { recurrenceScheduleId: recurrence.id },
    });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].properties, {});
    assert.deepEqual(getCscControls((await taskRow()).properties, 'iso-2022'), [
      'existing-control',
    ]);
    assert.equal(
      await prisma.notification.count({
        where: { teamId, type: 'TASK_CREATED' },
      }),
      1
    );
  });
  it('keeps explicit disconnected-retention cleanup available without a paid license', async () => {
    await prisma.fleetConnection.update({
      where: { teamId },
      data: {
        status: 'DISCONNECTED',
        deleteAfter: new Date(Date.now() - 1000),
      },
    });
    await jobs.taskList['fleet-retention-cleanup']!({}, {} as never);
    await jobs.taskList['fleet-retention-cleanup']!({}, {} as never);
    assert.equal(fleetDeletes, 1);
    assert.equal(
      (await prisma.fleetConnection.findUniqueOrThrow({ where: { teamId } }))
        .status,
      'DELETED'
    );
    assert.equal(await prisma.task.count({ where: { teamId } }), 1);
  });
});
