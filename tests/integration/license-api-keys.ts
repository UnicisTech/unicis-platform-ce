import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import {
  getApiKeyAccess,
  getApiKeyMembership,
  requireApiKeyCreation,
} from '@/lib/api-keys/access';
import {
  createApiKey,
  fetchApiKeys,
  deleteApiKey,
  hashApiKey,
} from '@/models/apiKey';
import { verifyApiKey } from '@/lib/api-key-auth';
import env from '@/lib/env';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';

const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'API-key licensing tests require matching disposable local database URLs'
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
  LICENSE_ENCRYPTION_KEY_ID: 'api-key-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'api-key-test',
    keys: { 'api-key-test': encryptionKey },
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

env.teamFeatures.apiKey = true;
const bearer = 'TEST_ONLY_EXISTING_API_KEY_CREDENTIAL';
const member = () => ({ teamId, role: 'ADMIN' as const });

describe('API-key management over signed grants and real stored credentials', () => {
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    const email = `${userId}@api-key-license.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable API key fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable API key fixture',
        subscription: {
          create: { userEmail: email, plan: 'ULTIMATE', status: 'ACTIVE' },
        },
      },
    });
    await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
    await prisma.apiKey.create({
      data: {
        name: 'Existing credential',
        teamId,
        hashedKey: hashApiKey(bearer),
      },
    });
  });
  afterEach(async () => {
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });
  after(async () => {
    await prisma.$disconnect();
  });

  it('does not grant creation from active Ultimate billing or the feature flag', async () => {
    await assert.rejects(requireApiKeyCreation(member()), {
      code: 'LICENSE_REQUIRED',
    });
    assert.equal(await prisma.apiKey.count({ where: { teamId } }), 1);
    assert.equal((await getApiKeyAccess(member())).canRevoke, true);
    assert.equal((await getApiKeyMembership(userId, teamId))?.teamId, teamId);
    assert.equal(await getApiKeyMembership(randomUUID(), teamId), null);
  });
  it('permits signed Premium/Ultimate and stores only hashes; ordinary lists contain no credential', async () => {
    await prisma.subscription.update({
      where: { teamId },
      data: { plan: 'COMMUNITY', status: 'PENDING' },
    });
    for (const [index, tier] of (['PREMIUM', 'ULTIMATE'] as const).entries()) {
      await signed(tier, 3600, index + 1);
      await requireApiKeyCreation(member());
      const raw = await createApiKey({ name: `New ${tier}`, teamId });
      const stored = await prisma.apiKey.findUniqueOrThrow({
        where: { hashedKey: hashApiKey(raw) },
      });
      assert.notEqual(stored.hashedKey, raw);
      assert.equal(stored.teamId, teamId);
      const list = await fetchApiKeys(teamId);
      assert.equal(JSON.stringify(list).includes(raw), false);
      assert.equal(JSON.stringify(list).includes(stored.hashedKey), false);
      assert.equal(
        list.some((key) => 'hashedKey' in key),
        false
      );
    }
  });
  it('blocks new issuance at known expiry while the existing Bearer key can read and revoke', async () => {
    const expiry = await signed('PREMIUM', 3);
    await requireApiKeyCreation(member());
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    await assert.rejects(requireApiKeyCreation(member()), {
      code: 'LICENSE_REQUIRED',
    });
    const auth = await verifyApiKey(bearer, teamId);
    assert.equal(auth.apiKey.teamId, teamId);
    assert.equal((await getApiKeyAccess(member())).canRevoke, true);
    assert.equal((await fetchApiKeys(teamId)).length, 1);
    assert.equal((await deleteApiKey(auth.apiKey.id, teamId)).count, 1);
    await assert.rejects(verifyApiKey(bearer, teamId), { status: 401 });
  });
  it('applies signed revocation without automatically deleting valid API keys', async () => {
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
    await assert.rejects(requireApiKeyCreation(member()), {
      code: 'LICENSE_REQUIRED',
    });
    assert.equal((await getApiKeyAccess(member())).status, 'revoked');
    assert.equal((await verifyApiKey(bearer, teamId)).apiKey.teamId, teamId);
    assert.equal(await prisma.apiKey.count({ where: { teamId } }), 1);
  });
  it('cannot delete another team credential even with its exact ID', async () => {
    const ownKey = await prisma.apiKey.findUniqueOrThrow({
      where: { hashedKey: hashApiKey(bearer) },
    });
    assert.equal((await deleteApiKey(ownKey.id, randomUUID())).count, 0);
    assert.equal(await prisma.apiKey.count({ where: { id: ownKey.id } }), 1);
    assert.equal((await deleteApiKey(ownKey.id, teamId)).count, 1);
  });
  it('denies tampered proof without breaking authentication or historical metadata', async () => {
    await signed('PREMIUM');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_API_KEY_LICENSE' },
    });
    await assert.rejects(requireApiKeyCreation(member()), {
      code: 'LICENSE_REQUIRED',
    });
    assert.equal((await getApiKeyAccess(member())).status, 'invalid');
    assert.equal((await verifyApiKey(bearer, teamId)).apiKey.teamId, teamId);
    assert.equal((await fetchApiKeys(teamId)).length, 1);
  });
});
