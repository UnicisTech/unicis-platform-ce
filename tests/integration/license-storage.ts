import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, beforeEach, describe, it, mock } from 'node:test';
import {
  NOW,
  TEAM,
  TEST_KEY,
  signingFixture,
} from '../../__tests__/helpers/licensing';
import { prisma } from '@/lib/prisma';
import { serializeForApi } from '@/lib/serialize';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import {
  createLicenseKeyFile,
  LicenseKeyStorageError,
} from '@/lib/licensing/key-file';
import { LicenseDataError } from '@/lib/licensing/encoding';
import {
  createLicenseVerifier,
  type VerifiedGrant,
} from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';

// Require explicit opt-in. Never fall back to dotenv's application DATABASE_URL.
const testUrl = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (!testUrl)
  throw new Error(
    'Set LICENSEGATE_TEST_DATABASE_URL to a disposable local database'
  );
const parsed = new URL(testUrl);
if (
  parsed.hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(parsed.pathname) ||
  process.env.DATABASE_URL !== testUrl
)
  throw new Error(
    'License storage tests require matching explicit disposable local database URLs'
  );

describe('isolated license persistence', () => {
  const fixture = signingFixture();
  const verifier = createLicenseVerifier(fixture.config);
  const cipher = createLicenseCipher({
    activeKeyId: 'test-encryption',
    keys: { 'test-encryption': randomBytes(32).toString('base64') },
  });
  const store = createLicenseStore({ verifier, cipher });
  let teamId: string;
  let email: string;
  const extraTeams: string[] = [];

  const online = (
    options: {
      revision?: number;
      tier?: 'PREMIUM' | 'ULTIMATE';
      nowMs?: number;
      forTeamId?: string;
    } = {}
  ) => {
    const targetTeamId = options.forTeamId ?? teamId;
    const claims = fixture.online({
      jti: randomUUID(),
      request: { teamId: targetTeamId, hostingType: 'saas' },
      license: {
        ...fixture.license,
        teamId: targetTeamId,
        revision: options.revision ?? 1,
        tier: options.tier ?? 'PREMIUM',
      },
    });
    const token = fixture.token(claims);
    const result = verifier.verifyOnline(token, {
      ...fixture.context(claims),
      teamId: targetTeamId,
      nowMs: options.nowMs ?? NOW,
    });
    if (result.kind !== 'valid') throw new Error('Test grant was not valid');
    return { grant: result.grant, token };
  };
  beforeEach(async () => {
    teamId = randomUUID();
    email = `${teamId}@license-storage.example.test`;
    await prisma.user.create({
      data: { name: 'License storage fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        name: 'License storage fixture',
        slug: teamId,
        subscription: {
          create: {
            user: { connect: { email } },
            plan: 'PREMIUM',
            status: 'ACTIVE',
            payments: {
              create: { date: new Date(NOW), amount: 1500, status: 'SUCCESS' },
            },
          },
        },
      },
    });
  });
  afterEach(async () => {
    await prisma.team.deleteMany({
      where: { id: { in: [teamId, ...extraTeams.splice(0)] } },
    });
    await prisma.user.deleteMany({ where: { email } });
  });
  after(async () => {
    await prisma.$disconnect();
  });

  it('creates one local key only for a verified license and refuses to replace a lost key', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'unicis-test-license-key-'));
    const path = join(folder, 'license-keys.json');
    const makeStore = () => {
      const keyFile = createLicenseKeyFile(path);
      return createLicenseStore({ verifier, cipher: keyFile.cipher, keyFile });
    };
    try {
      const first = makeStore();
      assert.deepEqual(await first.getState(teamId, 'saas'), {
        status: 'unverified',
      });
      assert.equal(existsSync(path), false);
      const { grant } = online();
      const secondTeamId = randomUUID();
      extraTeams.push(secondTeamId);
      await prisma.team.create({
        data: {
          id: secondTeamId,
          name: 'Second license team',
          slug: secondTeamId,
        },
      });
      await Promise.all([
        first.save({ teamId, grant, licenseKey: TEST_KEY }),
        makeStore().save({
          teamId: secondTeamId,
          grant: online({ forTeamId: secondTeamId }).grant,
          licenseKey: TEST_KEY,
        }),
      ]);
      assert.equal(statSync(path).mode & 0o777, 0o600);
      assert.equal(await makeStore().getKey(teamId), TEST_KEY);
      assert.equal(await makeStore().getKey(secondTeamId), TEST_KEY);

      const backup = path + '.backup';
      renameSync(path, backup);
      await assert.rejects(
        makeStore().save({ teamId, grant, licenseKey: TEST_KEY }),
        LicenseKeyStorageError
      );
      assert.equal(existsSync(path), false);
      renameSync(backup, path);
      assert.equal(
        (await makeStore().getState(teamId, 'saas')).status,
        'verified'
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('persists verified grants with encryption, preserving team and billing data', async () => {
    const before = await prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      include: { subscription: { include: { payments: true } } },
    });
    const { grant, token } = online();
    const result = await store.save({ teamId, grant, licenseKey: TEST_KEY });
    assert.equal(result.teamId, teamId);
    assert.equal(result.keyLast4, TEST_KEY.slice(-4));
    assert.equal(result.lastLicensedTier, 'PREMIUM');
    const raw = await prisma.teamLicense.findUniqueOrThrow({
      where: { teamId },
      select: { keyCiphertext: true, verifiedToken: true },
    });
    assert.ok(raw.keyCiphertext && !raw.keyCiphertext.includes(TEST_KEY));
    assert.ok(!raw.verifiedToken.includes(token));
    assert.equal(
      cipher.decrypt(raw.verifiedToken, teamId, 'license-proof'),
      token
    );
    assert.equal(await store.getKey(teamId), TEST_KEY);
    assert.deepEqual(await store.getState(teamId, 'saas'), {
      status: 'verified',
      snapshot: grant.snapshot,
      refreshUnavailable: false,
    });
    const after = await prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      include: { subscription: { include: { payments: true } } },
    });
    assert.deepEqual(after, before);
  });

  it('omits credentials and signed artifacts from ordinary and nested Prisma responses', async () => {
    const { grant, token } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    const row = await prisma.teamLicense.findUniqueOrThrow({
      where: { teamId },
    });
    const team = await prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      include: { license: true },
    });
    for (const value of [
      row,
      team.license,
      await store.getSummary(teamId, 'saas'),
    ]) {
      assert.ok(value);
      assert.ok(!Object.hasOwn(value, 'keyCiphertext'));
      assert.ok(!Object.hasOwn(value, 'verifiedToken'));
      const json = JSON.stringify(serializeForApi(value));
      assert.ok(!json.includes(TEST_KEY) && !json.includes(token));
    }
  });

  it('restores proofs after restart while retaining original verification time and binding', async () => {
    const { grant } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    const restarted = createLicenseStore({
      verifier: createLicenseVerifier(fixture.config),
      cipher,
    });
    assert.deepEqual(await restarted.getState(teamId, 'saas'), {
      status: 'verified',
      snapshot: grant.snapshot,
      refreshUnavailable: false,
    });
    assert.deepEqual(await restarted.getState(teamId, 'selfhosted'), {
      status: 'invalid',
    });
    const wrongTrust = createLicenseStore({
      verifier: createLicenseVerifier(signingFixture().config),
      cipher,
    });
    assert.deepEqual(await wrongTrust.getState(teamId, 'saas'), {
      status: 'invalid',
    });
  });

  it('rejects forged grants and invalid replacements while retaining the previous license', async () => {
    const { grant } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    const before = await store.getSummary(teamId, 'saas');
    await assert.rejects(
      store.save({
        teamId,
        grant: JSON.parse(JSON.stringify(grant)) as VerifiedGrant,
        licenseKey: TEST_KEY,
      }),
      LicenseDataError
    );
    await assert.rejects(
      store.save({ teamId, grant, licenseKey: 'different-key' }),
      LicenseDataError
    );
    await assert.rejects(
      store.save({ teamId: TEAM, grant, licenseKey: TEST_KEY }),
      LicenseDataError
    );
    assert.deepEqual(await store.getSummary(teamId, 'saas'), before);
    const newer = online({ revision: 2, tier: 'ULTIMATE' });
    await store.save({ teamId, grant: newer.grant, licenseKey: TEST_KEY });
    await assert.rejects(
      store.save({ teamId, grant, licenseKey: TEST_KEY }),
      LicenseDataError
    );
    const summary = await store.getSummary(teamId, 'saas');
    assert.equal(summary?.revision, 2);
    assert.equal(summary?.lastLicensedTier, 'ULTIMATE');
    assert.equal(await store.getKey(teamId), TEST_KEY);
  });

  it('rejects tampered signed claims, verification time, and encrypted proof', async () => {
    const { grant, token } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    );
    for (const license of [
      { ...claims.license, tier: 'ULTIMATE' },
      { ...claims.license, expiresAt: claims.license.expiresAt + 86400 },
    ]) {
      const changed = Buffer.from(
        JSON.stringify({ ...claims, license })
      ).toString('base64url');
      await prisma.teamLicense.update({
        where: { teamId },
        data: {
          verifiedToken: cipher.encrypt(
            `${header}.${changed}.${signature}`,
            teamId,
            'license-proof'
          ),
        },
      });
      assert.deepEqual(await store.getState(teamId, 'saas'), {
        status: 'invalid',
      });
      const summary = await store.getSummary(teamId, 'saas');
      assert.equal(summary?.lastLicensedTier, null);
      assert.equal(summary?.lastAuthoritativeStatus, 'INVALID');
    }
    await prisma.teamLicense.update({
      where: { teamId },
      data: {
        verifiedToken: cipher.encrypt(token, teamId, 'license-proof'),
        verifiedAt: new Date(NOW + 61000),
      },
    });
    assert.deepEqual(await store.getState(teamId, 'saas'), {
      status: 'invalid',
    });
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedAt: new Date(NOW), verifiedToken: '{}' },
    });
    assert.deepEqual(await store.getState(teamId, 'saas'), {
      status: 'invalid',
    });
    await assert.rejects(
      store.save({ teamId, grant: online().grant, licenseKey: TEST_KEY }),
      LicenseDataError
    );
  });

  it('does not resurrect revoked access on outage or repeated proof', async () => {
    const { grant } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    await prisma.teamLicense.update({
      where: { teamId },
      data: {
        lastAuthoritativeStatus: 'REVOKED',
        refreshUnavailable: true,
      },
    });
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    assert.deepEqual(await store.getState(teamId, 'saas'), {
      status: 'revoked',
    });
    const fresh = online({ revision: 2 });
    await store.save({ teamId, grant: fresh.grant, licenseKey: TEST_KEY });
    await prisma.teamLicense.update({
      where: { teamId },
      data: { refreshUnavailable: true },
    });
    assert.equal(
      (await store.getState(teamId, 'saas')).refreshUnavailable,
      true
    );
  });

  it('stores shared offline proofs without a key and makes repeated proof storage idempotent', async () => {
    const claims = fixture.offline({
      license: { ...fixture.license, teamId, hostingType: 'selfhosted' },
    });
    const token = fixture.token(claims, {
      header: { ...fixture.header, typ: 'unicis-license-offline+jwt' },
    });
    const grant = verifier.verifyOffline(token, {
      teamId,
      hostingType: 'selfhosted',
      nowMs: NOW,
    });
    await store.save({ teamId, grant });
    const later = verifier.verifyOffline(token, {
      teamId,
      hostingType: 'selfhosted',
      nowMs: NOW + 1000,
    });
    await store.save({ teamId, grant: later });
    assert.equal(await store.getKey(teamId), null);
    assert.deepEqual(
      await store.getState(teamId, 'selfhosted', undefined, NOW),
      {
        status: 'verified',
        snapshot: grant.snapshot,
        refreshUnavailable: false,
        clockHighWaterAtMs: NOW,
      }
    );
    const row = await prisma.teamLicense.findUniqueOrThrow({
      where: { teamId },
      select: {
        version: true,
        keyCiphertext: true,
      },
    });
    assert.deepEqual(row, {
      version: 1,
      keyCiphertext: null,
    });
    await assert.rejects(
      store.save({ teamId, grant, licenseKey: TEST_KEY }),
      LicenseDataError
    );
  });

  it('enforces database invariants and rejects moving ciphertext to another team', async () => {
    const { grant } = online();
    await store.save({ teamId, grant, licenseKey: TEST_KEY });
    const logs: unknown[][] = [];
    const logger = mock.method(console, 'log', (...args: unknown[]) => {
      logs.push(args);
    });
    try {
      for (const data of [
        { version: 0 },
        { keyCiphertext: null },
        { source: 'OFFLINE' as const },
      ])
        await assert.rejects(
          prisma.teamLicense.update({ where: { teamId }, data })
        );
      assert.ok(!JSON.stringify(logs).includes(TEST_KEY));
    } finally {
      logger.mock.restore();
    }
    const other = randomUUID();
    extraTeams.push(other);
    await prisma.team.create({
      data: { id: other, slug: other, name: 'Second fixture' },
    });
    await prisma.teamLicense.update({
      where: { teamId },
      data: { teamId: other },
    });
    assert.deepEqual(await store.getState(other, 'saas'), {
      status: 'invalid',
    });
    await assert.rejects(store.getKey(other), LicenseDataError);
    assert.deepEqual(await store.getState(teamId, 'saas'), {
      status: 'unverified',
    });
  });

  it('does not overwrite a later acceptance with an older verification', async () => {
    const first = online();
    const later = online({ nowMs: NOW + 1000 });
    await store.save({ teamId, grant: later.grant, licenseKey: TEST_KEY });
    await assert.rejects(
      store.save({ teamId, grant: first.grant, licenseKey: TEST_KEY }),
      LicenseDataError
    );
    assert.equal(
      (await store.getSummary(teamId, 'saas'))?.verifiedAt,
      new Date(NOW + 1000).toISOString()
    );
  });
});
