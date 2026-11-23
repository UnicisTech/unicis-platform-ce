import { toPlainText } from '@react-email/render';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import type { NextApiRequest, NextApiResponse } from 'next';
import { encode } from 'next-auth/jwt';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { getTeamEntitlementView } from '@/lib/licensing/view';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';
import env from '@/lib/env';
const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'UI licensing tests require matching disposable local database URLs'
  );
const fixture = signingFixture();
env.matomo.enabled = false;
const encryptionKey = randomBytes(32).toString('base64');
Object.assign(process.env, {
  DEPLOYMENT_MODE: 'saas',
  LICENSEGATE_ALLOW_NETWORK: 'false',
  LICENSEGATE_BASE_URL: fixture.config.issuer,
  LICENSEGATE_ISSUER: fixture.config.issuer,
  LICENSEGATE_USER_ID: fixture.config.accountId,
  LICENSEGATE_PUBLIC_KEYS: JSON.stringify(fixture.config.publicKeys),
  LICENSE_ENCRYPTION_KEY: encryptionKey,
  LICENSE_ENCRYPTION_KEY_ID: 'ui-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'ui-test',
    keys: { 'ui-test': encryptionKey },
  }),
});
let teamId: string, userId: string;
const signed = async (
  tier: 'PREMIUM' | 'ULTIMATE',
  lifetime = 3600,
  revision = 1
) => {
  const now = Date.now(),
    seconds = Math.floor(now / 1000);
  const claims = fixture.online({
    iat: seconds,
    exp: seconds + lifetime,
    jti: randomUUID(),
    request: { teamId, hostingType: 'saas' },
    license: {
      ...fixture.license,
      id: teamId,
      teamId,
      tier,
      revision,
      expiresAt: seconds + lifetime,
    },
  });
  const result = verifier.verifyOnline(fixture.token(claims), {
    teamId,
    hostingType: 'saas',
    licenseKey: TEST_KEY,
    nonce: claims.nonce,
    startedAtMs: now,
    nowMs: now,
  });
  assert.equal(result.kind, 'valid');
  await store.save({ teamId, grant: result.grant, licenseKey: TEST_KEY });
  return (seconds + lifetime) * 1000;
};

// Real NextAuth sessions and handlers on loopback HTTP. External email transport
// is replaced with an in-memory Resend response; no message is actually sent.
const authSecret = randomBytes(32).toString('base64');
Object.assign(env.nextAuth, { secret: authSecret });
Object.assign(env.resend, {
  apiKey: 're_test_not_a_real_key',
  from: 'test@example.invalid',
});
Object.assign(env, {
  appUrl: 'http://127.0.0.1',
  authProviders: 'credentials',
  billingEmail: 'billing@example.invalid',
});
Object.assign(env.teamFeatures, {
  sso: true,
  dsync: true,
  webhook: true,
  apiKey: true,
  auditLog: true,
});
process.env.NEXTAUTH_SECRET = authSecret;
process.env.NEXTAUTH_URL = 'http://127.0.0.1';
for (const key of [
  'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_METRICS_HEADERS',
  'OTEL_EXPORTER_OTLP_METRICS_PROTOCOL',
])
  delete process.env[key];
const realFetch = global.fetch;
let origin: string, outsiderId: string, cookie: string;
const deliveredFixtures: string[] = [];
let handlers: {
  hasPlan: typeof import('@/pages/api/has-plan').default;
  metadata: typeof import('@/pages/api/teams/[slug]/entitlement').default;
  teams: typeof import('@/pages/api/teams').default;
  billing: typeof import('@/pages/api/teams/[slug]/billing').default;
  access: typeof import('@/lib/teams').getTeamAccess;
};
const server = createServer(async (req, res) => {
  const address = new URL(req.url || '/', origin);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const request = Object.assign(req, {
    body: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {},
    cookies: Object.fromEntries(
      (req.headers.cookie || '')
        .split(';')
        .filter(Boolean)
        .map((value) => value.trim().split('='))
    ),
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
    if (address.pathname === '/api/has-plan')
      return await handlers.hasPlan(request, response);
    if (address.pathname === '/api/teams')
      return await handlers.teams(request, response);
    if (address.pathname === '/test/access') {
      const access = await handlers.access(request, response, request.query);
      return response.status(access ? 200 : 404).json(
        access
          ? {
              plan: access.plan,
              teamFeatures: access.teamFeatures,
              entitlement: access.entitlement,
            }
          : { error: 'Not Found' }
      );
    }
    const match = address.pathname.match(
      /^\/api\/teams\/([^/]+)\/(entitlement|billing)$/
    );
    if (match) {
      request.query.slug = decodeURIComponent(match[1]);
      return await handlers[match[2] === 'billing' ? 'billing' : 'metadata'](
        request,
        response
      );
    }
    return response.status(404).json({ error: 'Not Found' });
  } catch (error) {
    return response.status(500).json({
      error: error instanceof Error ? error.message : 'Test handler failed',
    });
  }
});
const call = async (
  path: string,
  body?: unknown,
  sessionCookie: string | null = cookie
) => {
  const response = await realFetch(`${origin}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    headers: response.headers,
    data: await response.json(),
  };
};
const issueCookie = async (id: string) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  return `next-auth.session-token=${await encode({ secret: authSecret, token: { sub: id, name: user.name, email: user.email }, maxAge: 3600 })}`;
};

describe('Shared licensing display with real sessions, HTTP handlers and PostgreSQL', () => {
  before(async () => {
    global.fetch = async (input, options) => {
      const target = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      );
      if (target.hostname === 'api.resend.com') {
        const body = JSON.parse(String(options?.body));
        assert.deepEqual([body.to].flat(), ['billing@example.invalid']);
        deliveredFixtures.push(toPlainText(body.html));
        return new Response(
          JSON.stringify({ id: 'TEST_ONLY_EMAIL_RESPONSE' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error('Unexpected outbound request in isolated UI test');
    };
    const [hasPlan, metadata, teams, billing, access] = await Promise.all([
      import('@/pages/api/has-plan'),
      import('@/pages/api/teams/[slug]/entitlement'),
      import('@/pages/api/teams'),
      import('@/pages/api/teams/[slug]/billing'),
      import('@/lib/teams'),
    ]);
    handlers = {
      hasPlan: hasPlan.default,
      metadata: metadata.default,
      teams: teams.default,
      billing: billing.default,
      access: access.getTeamAccess,
    };
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    origin = `http://127.0.0.1:${address.port}`;
  });
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    outsiderId = randomUUID();
    deliveredFixtures.length = 0;
    await prisma.user.createMany({
      data: [
        {
          id: userId,
          name: 'UI licensing fixture',
          email: `${userId}@ui-license.example.invalid`,
        },
        {
          id: outsiderId,
          name: 'Outside fixture',
          email: `${outsiderId}@ui-license.example.invalid`,
        },
      ],
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'UI licensing fixture',
        subscription: {
          create: {
            userEmail: `${userId}@ui-license.example.invalid`,
            plan: 'ULTIMATE',
            status: 'ACTIVE',
          },
        },
      },
    });
    await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
    cookie = await issueCookie(userId);
  });
  afterEach(async () => {
    process.env.DEPLOYMENT_MODE = 'saas';
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({
      where: { id: { in: [userId, outsiderId] } },
    });
  });
  after(async () => {
    global.fetch = realFetch;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });
  it('authenticates actual sessions and reports Community despite active Ultimate billing', async () => {
    assert.equal(
      (await call(`/api/teams/${teamId}/entitlement`, undefined, null)).status,
      401
    );
    const metadata = await call(`/api/teams/${teamId}/entitlement`);
    assert.equal(metadata.status, 200);
    assert.equal(metadata.data.data.tier, 'COMMUNITY');
    assert.equal(metadata.headers.get('cache-control'), 'private, no-store');
    const check = await call('/api/has-plan', { teamId, plan: 'PREMIUM' });
    assert.deepEqual(check.data, { hasPlan: false, currentPlan: 'COMMUNITY' });
    const access = await call(`/test/access?slug=${teamId}`);
    assert.equal(access.status, 200);
    assert.equal(access.data.plan, 'COMMUNITY');
    const list = await call('/api/teams');
    assert.equal(list.data.data[0].entitlement.tier, 'COMMUNITY');
    assert.equal(list.data.data[0].subscription.plan, 'ULTIMATE');
  });
  for (const [mode, expectedHostingType] of [
    ['saas', 'saas'],
    ['selfhosted', 'selfhosted'],
    [undefined, 'Unconfigured (check DEPLOYMENT_MODE)'],
    ['invalid-mode', 'Unconfigured (check DEPLOYMENT_MODE)'],
  ] as const) {
    it(`emails the authorized team and hosting type for ${mode ?? 'unset'} without granting paid access`, async () => {
      if (mode === undefined) delete process.env.DEPLOYMENT_MODE;
      else process.env.DEPLOYMENT_MODE = mode;
      const slug = `billing-${teamId}`;
      await prisma.team.update({ where: { id: teamId }, data: { slug } });
      const response = await call(`/api/teams/${slug}/billing`, {
        companyName: 'Test company',
        address: 'Test address',
        zipCode: '00000',
        country: 'Test country',
        vatId: 'TEST',
        email: 'customer@example.invalid',
        subscription: 'PREMIUM',
        billingPeriod: 'annual',
        teamId: 'team-from-request',
        hostingType: 'mode-from-request',
      });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      assert.equal(deliveredFixtures.length, 1);
      const email = deliveredFixtures[0];
      assert.ok(email.includes(`Team ID: ${teamId}`));
      assert.ok(email.includes(`Hosting type: ${expectedHostingType}`));
      assert.doesNotMatch(
        email,
        /team-from-request|mode-from-request|invalid-mode/
      );

      const subscription = await prisma.subscription.findUniqueOrThrow({
        where: { teamId },
      });
      assert.equal(subscription.plan, 'PREMIUM');
      assert.equal(subscription.status, 'PENDING');
      assert.equal(subscription.isAnnual, true);
      const payment = await prisma.payment.findFirstOrThrow({
        where: { subscriptionId: subscription.id },
      });
      assert.equal(payment.amount, 1);
      assert.equal(await prisma.teamLicense.count({ where: { teamId } }), 0);
      assert.equal((await getTeamEntitlementView(teamId)).tier, 'COMMUNITY');
      assert.equal(
        (await call('/api/has-plan', { teamId, plan: 'PREMIUM' })).data.hasPlan,
        false
      );
    });
  }
  it('uses verified Premium while an Ultimate payment request remains pending', async () => {
    await signed('PREMIUM');
    await prisma.subscription.update({
      where: { teamId },
      data: { plan: 'ULTIMATE', status: 'PENDING' },
    });
    assert.equal(
      (await call(`/api/teams/${teamId}/entitlement`)).data.data.tier,
      'PREMIUM'
    );
    assert.equal(
      (await call('/api/has-plan', { teamId, plan: 'PREMIUM' })).data.hasPlan,
      true
    );
    assert.equal(
      (await call('/api/has-plan', { teamId, plan: 'ULTIMATE' })).data.hasPlan,
      false
    );
    assert.equal(
      (await call(`/test/access?slug=${teamId}`)).data.plan,
      'PREMIUM'
    );
  });
  it('shows tier/expiry renewal under the same key without billing or browser key changes', async () => {
    await signed('PREMIUM');
    assert.equal(
      (await call(`/api/teams/${teamId}/entitlement`)).data.data.tier,
      'PREMIUM'
    );
    const expiry = await signed('ULTIMATE', 7200, 2);
    const renewed = (await call(`/api/teams/${teamId}/entitlement`)).data.data;
    assert.equal(renewed.tier, 'ULTIMATE');
    assert.equal(Date.parse(renewed.expiresAt), expiry);
    assert.equal(
      (await call('/api/has-plan', { teamId, plan: 'ULTIMATE' })).data.hasPlan,
      true
    );
    assert.equal(
      (await prisma.subscription.findUniqueOrThrow({ where: { teamId } })).plan,
      'ULTIMATE'
    );
    assert.equal(await store.getKey(teamId), TEST_KEY);
    assert.ok(!JSON.stringify(renewed).includes(TEST_KEY));
  });
  it('enforces expiry on metadata/legacy queries while retaining authorized SSR navigation', async () => {
    const expiry = await signed('ULTIMATE', 3);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    const metadata = (await call(`/api/teams/${teamId}/entitlement`)).data.data;
    assert.equal(metadata.tier, 'COMMUNITY');
    assert.equal(metadata.status, 'expired');
    const access = await call(`/test/access?slug=${teamId}`);
    assert.equal(access.status, 200);
    assert.equal(access.data.teamFeatures.auditLog, true);
    assert.equal(access.data.teamFeatures.apiKey, true);
    assert.equal(
      (await call('/api/has-plan', { teamId, plan: 'ULTIMATE' })).data.hasPlan,
      false
    );
  });
  it('fails closed on damaged proof and keeps secrets out of shared JSON responses', async () => {
    await signed('ULTIMATE');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_UI_PROOF' },
    });
    const metadata = await call(`/api/teams/${teamId}/entitlement`);
    assert.equal(metadata.data.data.tier, 'COMMUNITY');
    assert.equal(metadata.data.data.status, 'invalid');
    for (const payload of [
      metadata.data,
      (await call('/api/teams')).data,
      (await call(`/test/access?slug=${teamId}`)).data,
    ]) {
      const json = JSON.stringify(payload);
      assert.ok(!json.includes(TEST_KEY));
      assert.ok(!json.includes('TEST_ONLY_DAMAGED_UI_PROOF'));
      assert.ok(!json.includes('keyCiphertext'));
      assert.ok(!json.includes('verifiedToken'));
    }
  });
  it('does not reveal another team’s tier or allow billing writes across current membership', async () => {
    const outsider = await issueCookie(outsiderId);
    assert.equal(
      (await call(`/api/teams/${teamId}/entitlement`, undefined, outsider))
        .status,
      403
    );
    assert.equal(
      (await call('/api/has-plan', { teamId, plan: 'ULTIMATE' }, outsider))
        .status,
      403
    );
    assert.equal(
      (await call(`/test/access?slug=${teamId}`, undefined, outsider)).status,
      404
    );
    assert.deepEqual(
      (await call('/api/teams', undefined, outsider)).data.data,
      []
    );
  });
  it('rejects invalid billing selections before the fake email transport or payment writes', async () => {
    const response = await call(`/api/teams/${teamId}/billing`, {
      subscription: 'OTHER',
      billingPeriod: 'annual',
    });
    assert.equal(response.status, 400);
    assert.equal(deliveredFixtures.length, 0);
    assert.equal(
      await prisma.payment.count({ where: { subscription: { teamId } } }),
      0
    );
  });
});
