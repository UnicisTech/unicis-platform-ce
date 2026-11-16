import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { getAiAccess, getAiMembership } from '@/lib/ai/access';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';

const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'AI licensing tests require matching disposable local database URLs'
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
  LICENSE_ENCRYPTION_KEY_ID: 'ai-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'ai-test',
    keys: { 'ai-test': encryptionKey },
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

describe('AI access over actual encrypted and signed license state', () => {
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    const email = `${userId}@ai-license.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable AI fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable AI fixture',
        subscription: {
          create: { userEmail: email, plan: 'ULTIMATE', status: 'ACTIVE' },
        },
      },
    });
    await prisma.teamMember.create({
      data: { teamId, userId, role: 'MEMBER' },
    });
  });
  afterEach(async () => {
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });
  after(async () => {
    await prisma.$disconnect();
  });

  it('cannot grant new inference from active Ultimate billing alone', async () => {
    assert.equal((await getAiAccess(teamId, 'MEMBER')).canExecute, false);
    assert.equal((await getAiMembership(userId, teamId))?.teamId, teamId);
  });
  it('accepts stored verified Premium and Ultimate, independently of billing', async () => {
    await prisma.subscription.update({
      where: { teamId },
      data: { plan: 'COMMUNITY', status: 'PENDING' },
    });
    await signed('PREMIUM');
    assert.equal((await getAiAccess(teamId, 'MEMBER')).canExecute, true);
    await signed('ULTIMATE', 3600, 2);
    assert.equal((await getAiAccess(teamId, 'AUDITOR')).canExecute, true);
    assert.equal(await getAiMembership(randomUUID(), teamId), null);
    await prisma.teamMember.delete({
      where: { teamId_userId: { teamId, userId } },
    });
    assert.equal(await getAiMembership(userId, teamId), null);
  });
  it('enforces expiry without a worker or a new online check', async () => {
    const expiry = await signed('PREMIUM', 3);
    assert.equal((await getAiAccess(teamId, 'MEMBER')).canExecute, true);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    const access = await getAiAccess(teamId, 'MEMBER');
    assert.equal(access.canExecute, false);
    assert.equal(access.status, 'expired');
  });
  it('denies modified encrypted proof despite an active paid billing row', async () => {
    await signed('PREMIUM');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_INVALID_AI_PROOF' },
    });
    const access = await getAiAccess(teamId, 'MEMBER');
    assert.equal(access.canExecute, false);
    assert.equal(access.status, 'invalid');
  });
  it('observes signed revocation on the next lookup without removing team data', async () => {
    await signed('PREMIUM');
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
    const access = await getAiAccess(teamId, 'MEMBER');
    assert.equal(access.canExecute, false);
    assert.equal(access.status, 'revoked');
    assert.equal(await prisma.teamMember.count({ where: { teamId } }), 1);
    assert.equal(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } })).id,
      teamId
    );
  });
});
