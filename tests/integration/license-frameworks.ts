import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import {
  requireFrameworkWrite,
  requireFrameworkSelection,
  getFrameworkAccess,
} from '@/lib/csc/access';
import { addControlsToIssue } from '@/models/csc';
import {
  getCscStatusesBySlugAndIso,
  getCscIso,
  setCscStatus,
  setCscIso,
} from '@/models/team';
import {
  getTeamCscIso,
  getCscControls,
  getTeamCscStatuses,
} from '@/lib/properties';
import type { ISO } from 'types';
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
    'Framework licensing tests require matching disposable local database URLs'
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
  LICENSE_ENCRYPTION_KEY_ID: 'framework-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'framework-test',
    keys: { 'framework-test': encryptionKey },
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

const membership = () =>
  prisma.teamMember.findFirstOrThrow({ where: { teamId, userId } });
const actor = () => ({
  id: userId,
  name: 'Test actor',
  email: `${userId}@framework-license.example.invalid`,
  image: null,
  roles: [],
});
const writeStatus = async (framework: ISO) => {
  await requireFrameworkWrite(await membership(), framework);
  return setCscStatus({
    slug: teamId,
    framework,
    control: 'existing-control',
    value: 'planned',
  });
};
const addControl = async (ISO: ISO) => {
  await requireFrameworkWrite(await membership(), ISO);
  return addControlsToIssue({
    user: actor(),
    slug: teamId,
    taskNumber: 1,
    ISO,
    controls: ['existing-control'],
  });
};
const select = async (iso: ISO[]) => {
  const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
  await requireFrameworkSelection(
    await membership(),
    getTeamCscIso(team.properties),
    iso
  );
  return setCscIso({ slug: teamId, iso });
};
describe('Framework guards and model writes over actual signed/encrypted state', () => {
  beforeEach(async () => {
    teamId = randomUUID();
    userId = randomUUID();
    const email = `${userId}@framework-license.example.invalid`;
    await prisma.user.create({
      data: { id: userId, name: 'Disposable framework fixture', email },
    });
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable framework fixture',
        subscription: {
          create: { userEmail: email, plan: 'ULTIMATE', status: 'ACTIVE' },
        },
      },
    });
    await prisma.teamMember.create({ data: { teamId, userId, role: 'ADMIN' } });
    await prisma.task.create({
      data: {
        teamId,
        authorId: userId,
        taskNumber: 1,
        title: 'Base task',
        description: '',
        status: 'todo',
        properties: { custom: 'preserved' },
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
  it('ignores active Ultimate billing, retains base writes and never persists defaults during reads', async () => {
    assert.deepEqual(await getCscIso({ slug: teamId }), ['mvsp']);
    assert.ok(
      Object.keys(await getCscStatusesBySlugAndIso(teamId, 'soc2v2')).length > 0
    );
    assert.deepEqual(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } }))
        .properties,
      {}
    );
    await assert.rejects(writeStatus('iso-2022'), { code: 'LICENSE_REQUIRED' });
    await writeStatus('mvsp');
    await addControl('gdpr');
    const task = await prisma.task.findFirstOrThrow({ where: { teamId } });
    assert.deepEqual(getCscControls(task.properties, 'gdpr'), [
      'existing-control',
    ]);
    assert.equal(
      (task.properties as Record<string, unknown>).custom,
      'preserved'
    );
  });
  it('uses signed Premium and Ultimate allocation independently of billing', async () => {
    await prisma.subscription.update({
      where: { teamId },
      data: { plan: 'COMMUNITY', status: 'PENDING' },
    });
    await signed('PREMIUM');
    await writeStatus('iso-2022');
    await addControl('iso-2022');
    await assert.rejects(writeStatus('soc2v2'), { code: 'LICENSE_REQUIRED' });
    await signed('ULTIMATE', 3600, 2);
    await writeStatus('soc2v2');
    await addControl('pcidss_v401');
    assert.equal(
      (await getCscStatusesBySlugAndIso(teamId, 'iso-2022'))[
        'existing-control'
      ],
      'planned'
    );
    assert.equal(
      (await getCscStatusesBySlugAndIso(teamId, 'soc2v2'))['existing-control'],
      'planned'
    );
  });
  it('stops paid writes at expiry without a worker while preserving historical data and base task edits', async () => {
    const expiry = await signed('PREMIUM', 3);
    await writeStatus('iso-2022');
    await addControl('iso-2022');
    await select(['mvsp', 'iso-2022']);
    const before = await prisma.task.findFirstOrThrow({ where: { teamId } });
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now() + 25))
    );
    await assert.rejects(writeStatus('iso-2022'), { code: 'LICENSE_REQUIRED' });
    await assert.rejects(addControl('iso-2022'), { code: 'LICENSE_REQUIRED' });
    assert.equal(
      (await getCscStatusesBySlugAndIso(teamId, 'iso-2022'))[
        'existing-control'
      ],
      'planned'
    );
    assert.deepEqual(
      (await prisma.task.findFirstOrThrow({ where: { teamId } })).properties,
      before.properties
    );
    assert.deepEqual(await getCscIso({ slug: teamId }), ['mvsp', 'iso-2022']);
    await prisma.task.update({
      where: { id: before.id },
      data: { title: 'Base edit remains available' },
    });
    await writeStatus('mvsp');
  });
  it('fails closed on encrypted proof damage without removing paid data', async () => {
    await signed('ULTIMATE');
    await writeStatus('soc2v2');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_FRAMEWORK_PROOF' },
    });
    await assert.rejects(writeStatus('soc2v2'), { code: 'LICENSE_REQUIRED' });
    assert.deepEqual((await getFrameworkAccess(teamId)).availableFrameworks, [
      'mvsp',
      'gdpr',
    ]);
    assert.equal(
      (await getCscStatusesBySlugAndIso(teamId, 'soc2v2'))['existing-control'],
      'planned'
    );
    await writeStatus('gdpr');
  });
  it('retains deselected paid data and allows reduction while blocking new paid selections after loss', async () => {
    await signed('ULTIMATE');
    await writeStatus('soc2v2');
    await addControl('soc2v2');
    await select(['mvsp', 'iso-2022', 'soc2v2']);
    await prisma.teamLicense.delete({ where: { teamId } });
    await select(['mvsp', 'soc2v2']);
    await assert.rejects(select(['mvsp', 'soc2v2', 'nistcsfv2']), {
      code: 'LICENSE_REQUIRED',
    });
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    assert.deepEqual(getTeamCscIso(team.properties), ['mvsp', 'soc2v2']);
    assert.equal(
      getTeamCscStatuses(team.properties, 'soc2v2')['existing-control'],
      'planned'
    );
    assert.deepEqual(
      getCscControls(
        (await prisma.task.findFirstOrThrow({ where: { teamId } })).properties,
        'soc2v2'
      ),
      ['existing-control']
    );
    await select(['mvsp']);
  });
  it('observes signed revocation and current role removal before subsequent mutations', async () => {
    await signed('PREMIUM');
    await addControl('iso-2022');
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
    await assert.rejects(addControl('iso-2022'), { code: 'LICENSE_REQUIRED' });
    await writeStatus('gdpr');
    await prisma.teamMember.updateMany({
      where: { teamId, userId },
      data: { role: 'AUDITOR' },
    });
    await assert.rejects(writeStatus('gdpr'), { code: 'FORBIDDEN' });
    assert.equal(
      (await getCscStatusesBySlugAndIso(teamId, 'gdpr'))['existing-control'],
      'planned'
    );
  });
});
