import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import {
  getAssetAccess,
  requireAssetAccess,
  requireAssetPermission,
} from '@/lib/fleet/access';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';

const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'Asset licensing tests require matching disposable local database URLs'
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
  LICENSE_ENCRYPTION_KEY_ID: 'asset-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'asset-test',
    keys: { 'asset-test': encryptionKey },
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

describe('Asset guards over actual encrypted and signed license state', () => {
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    const email = `${userId}@asset-license.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable Asset guard fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable Asset guard fixture',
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
    await prisma.$disconnect();
  });

  it('keeps reads available but refuses paid operations despite an active Ultimate billing row', async () => {
    await assert.rejects(
      requireAssetAccess(
        userId,
        teamId,
        'team_fleet_connect',
        'create',
        'write'
      ),
      { code: 'LICENSE_REQUIRED' }
    );
    await requireAssetAccess(
      userId,
      teamId,
      'asset_dashboard',
      'read',
      'basicExport'
    );
    assert.equal((await getAssetAccess(teamId, 'ADMIN')).canRead, true);
  });
  it('accepts only the Ultimate tier after authenticating the stored proof and binding', async () => {
    await signed('PREMIUM');
    await assert.rejects(requireAssetAccess(userId, teamId), {
      code: 'LICENSE_REQUIRED',
    });
    await signed('ULTIMATE', 3600, 2);
    await requireAssetAccess(userId, teamId);
    assert.equal((await getAssetAccess(teamId, 'ADMIN')).canWrite, true);
    await assert.rejects(requireAssetAccess(randomUUID(), teamId), {
      code: 'PERMISSION_DENIED',
    });
  });
  it('enforces known expiry on access without a worker and retains reads afterwards', async () => {
    const expiresAt = await signed('ULTIMATE', 3);
    await requireAssetAccess(userId, teamId);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiresAt - Date.now() + 25))
    );
    await assert.rejects(requireAssetAccess(userId, teamId), {
      code: 'LICENSE_REQUIRED',
    });
    assert.equal((await getAssetAccess(teamId, 'ADMIN')).status, 'expired');
    await requireAssetAccess(userId, teamId, 'asset_dashboard', 'read', 'read');
  });
  it('denies tampered encrypted state without granting from billing', async () => {
    await signed('ULTIMATE');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_CIPHERTEXT' },
    });
    await assert.rejects(requireAssetAccess(userId, teamId), {
      code: 'LICENSE_REQUIRED',
    });
    assert.equal((await getAssetAccess(teamId, 'ADMIN')).status, 'invalid');
  });
  it('applies a signed revocation without disconnecting Fleet, scheduling deletion or removing users', async () => {
    await signed('ULTIMATE');
    await prisma.fleetConnection.create({
      data: { teamId, status: 'CONNECTED' },
    });
    await prisma.fleetEnrollment.create({
      data: {
        teamId,
        userId,
        token: randomUUID(),
        status: 'COMPLETED',
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
    const now = Date.now(),
      claims = fixture.online({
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
    await assert.rejects(requireAssetAccess(userId, teamId), {
      code: 'LICENSE_REQUIRED',
    });
    const connection = await prisma.fleetConnection.findUniqueOrThrow({
      where: { teamId },
    });
    assert.equal(connection.status, 'CONNECTED');
    assert.equal(connection.deleteAfter, null);
    assert.equal(await prisma.teamMember.count({ where: { teamId } }), 1);
    assert.equal(
      await prisma.fleetEnrollment.count({
        where: { teamId, status: 'COMPLETED' },
      }),
      1
    );
    await requireAssetPermission(
      userId,
      teamId,
      'team_fleet_connect',
      'delete'
    );
    await requireAssetAccess(
      userId,
      teamId,
      'asset_dashboard',
      'read',
      'basicExport'
    );
  });
});
