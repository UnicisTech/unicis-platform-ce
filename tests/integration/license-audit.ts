import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { sendAudit, prepareAudit, getViewerToken } from '@/lib/retraced';
import env from '@/lib/env';
import { createServer } from 'node:http';
import { computeHash, type Event } from '@retracedhq/retraced';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';

const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'Audit licensing tests require matching disposable local database URLs'
  );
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
  LICENSE_ENCRYPTION_KEY_ID: 'audit-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'audit-test',
    keys: { 'audit-test': encryptionKey },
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

const events: Event[] = [];
const viewerGroups: string[] = [];
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname.endsWith('/event')) {
      assert.equal(
        req.headers.authorization,
        'token=TEST_ONLY_AUDIT_PROVIDER_KEY'
      );
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const event = JSON.parse(Buffer.concat(chunks).toString()) as Event;
      events.push(event);
      const id = randomUUID();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id, hash: computeHash(event, id).hashResult }));
    } else if (req.method === 'GET' && url.pathname.endsWith('/viewertoken')) {
      assert.equal(
        req.headers.authorization,
        'Token token=TEST_ONLY_AUDIT_PROVIDER_KEY'
      );
      viewerGroups.push(url.searchParams.get('group_id') || '');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ token: 'TEST_ONLY_GROUP_VIEWER_TOKEN' }));
    } else {
      res.statusCode = 404;
      res.end();
    }
  } catch {
    res.statusCode = 500;
    res.end();
  }
});
type AuditRequest = Parameters<typeof sendAudit>[0];
const request = async (
  action: AuditRequest['action'] = 'team.update'
): Promise<AuditRequest> => ({
  action,
  crud: action === 'team.delete' ? 'd' : 'u',
  team: await prisma.team.findUniqueOrThrow({ where: { id: teamId } }),
  user: await prisma.user.findUniqueOrThrow({ where: { id: userId } }),
});

describe('Audit over signed storage and the real Retraced SDK on loopback HTTP', () => {
  before(async () => {
    process.env.NO_PROXY = '127.0.0.1,localhost';
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    Object.assign(env.retraced, {
      url: `http://127.0.0.1:${address.port}/auditlog`,
      apiKey: 'TEST_ONLY_AUDIT_PROVIDER_KEY',
      projectId: 'TEST_ONLY_PROJECT',
    });
    env.teamFeatures.auditLog = true;
  });
  beforeEach(async () => {
    events.length = 0;
    viewerGroups.length = 0;
    teamId = randomUUID();
    userId = randomUUID();
    const email = `${userId}@audit-license.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable audit fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable audit fixture',
        subscription: {
          create: { userEmail: email, plan: 'ULTIMATE', status: 'ACTIVE' },
        },
      },
    });
    await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
  });
  afterEach(async () => {
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });
  after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    await prisma.$disconnect();
  });
  it('ignores active Ultimate billing while allowing a group-scoped historical viewer token', async () => {
    await sendAudit(await request());
    assert.equal(events.length, 0);
    assert.equal(
      await getViewerToken(teamId, userId),
      'TEST_ONLY_GROUP_VIEWER_TOKEN'
    );
    assert.deepEqual(viewerGroups, [teamId]);
  });
  it('requires an actual signed Ultimate grant independently of pending billing', async () => {
    await prisma.subscription.update({
      where: { teamId },
      data: { plan: 'COMMUNITY', status: 'PENDING' },
    });
    await signed('PREMIUM');
    await sendAudit(await request());
    assert.equal(events.length, 0);
    await signed('ULTIMATE', 3600, 2);
    await sendAudit(await request());
    assert.equal(events.length, 1);
    assert.equal(events[0].group?.id, teamId);
    assert.equal(events[0].actor?.id, userId);
    assert.equal(events[0].action, 'team.update');
  });
  it('stops new publication at expiry without a worker while history remains accessible', async () => {
    const expiry = await signed('ULTIMATE', 3);
    await sendAudit(await request());
    assert.equal(events.length, 1);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    await sendAudit(await request());
    assert.equal(events.length, 1);
    assert.equal(
      await getViewerToken(teamId, userId),
      'TEST_ONLY_GROUP_VIEWER_TOKEN'
    );
  });
  it('denies damaged encrypted proof without removing existing history', async () => {
    await signed('ULTIMATE');
    await sendAudit(await request());
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_AUDIT_PROOF' },
    });
    await sendAudit(await request());
    assert.equal(events.length, 1);
    assert.equal(
      await getViewerToken(teamId, userId),
      'TEST_ONLY_GROUP_VIEWER_TOKEN'
    );
  });
  it('captures final-event eligibility before the actual TeamLicense cascade deletion', async () => {
    await signed('ULTIMATE');
    const finish = await prepareAudit(await request('team.delete'));
    assert.equal(events.length, 0);
    await prisma.team.delete({ where: { id: teamId } });
    assert.equal(await prisma.teamLicense.count({ where: { teamId } }), 0);
    await finish();
    await finish();
    assert.equal(events.length, 1);
    assert.equal(events[0].action, 'team.delete');
    assert.equal(events[0].group?.id, teamId);
  });
  it('observes signed revocation without deleting team data or historical records', async () => {
    await signed('ULTIMATE');
    await sendAudit(await request());
    const now = Date.now();
    const claims = fixture.online({
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 60,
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
    await sendAudit(await request());
    assert.equal(events.length, 1);
    assert.equal(await prisma.teamMember.count({ where: { teamId } }), 1);
    assert.equal(
      await getViewerToken(teamId, userId),
      'TEST_ONLY_GROUP_VIEWER_TOKEN'
    );
  });
});
