import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import {
  makeWorkerUtils,
  type JobHelpers,
  type WorkerUtils,
} from 'graphile-worker';
import {
  NOW,
  TEST_KEY,
  signingFixture,
} from '../../__tests__/helpers/licensing';
import { prisma } from '@/lib/prisma';
import { LicenseDataError } from '@/lib/licensing/encoding';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { createOnlineLicenseClient } from '@/lib/licensing/online';
import { createLicenseRuntime } from '@/lib/licensing/runtime';
import { LicenseTransportError } from '@/lib/licensing/transport';
import { createLicenseTasks } from '@/workers/tasks/license-refresh';

const testUrl = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (!testUrl)
  throw new Error('Set an explicit disposable license test database URL');
const parsed = new URL(testUrl);
if (
  parsed.hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(parsed.pathname) ||
  process.env.DATABASE_URL !== testUrl
)
  throw new Error(
    'License refresh tests require matching disposable local database URLs'
  );
const HOUR = 3600000;
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('durable online license lifecycle', () => {
  const fixture = signingFixture();
  const cipher = createLicenseCipher({
    activeKeyId: 'test',
    keys: { test: randomBytes(32).toString('base64') },
  });
  const config = {
    hostingType: 'saas' as const,
    baseUrl: fixture.config.issuer,
    policy: { checkIntervalMs: HOUR, gracePeriodMs: 3 * HOUR },
    timeoutMs: 1000,
    maxAttempts: 1,
    transactionTimeoutMs: 10000,
  };
  let teamId: string;
  let clock: number;
  let tier: 'PREMIUM' | 'ULTIMATE';
  let revision: number;
  let expiry: number;
  let mode:
    | 'valid'
    | 'unavailable'
    | 'replay'
    | 'NOT_ACTIVE'
    | 'EXPIRED'
    | 'NOT_FOUND'
    | 'BINDING_MISMATCH'
    | 'UNCONFIGURED';
  let lastToken: string;
  let requests: number;
  let worker: WorkerUtils;
  const signed = (
    body: string,
    outcome = mode,
    licenseId = fixture.license.id
  ) => {
    const request = JSON.parse(body);
    const valid = outcome === 'valid';
    return fixture.token(
      fixture.online({
        iat: Math.floor(clock / 1000),
        exp: valid ? expiry : Math.floor(clock / 1000) + 60,
        nonce: request.nonce,
        jti: randomUUID(),
        request: { teamId: request.teamId, hostingType: request.hostingType },
        result: valid ? 'VALID' : outcome,
        license: valid
          ? {
              ...fixture.license,
              id: licenseId,
              teamId: request.teamId,
              hostingType: request.hostingType,
              tier,
              revision,
              expiresAt: expiry,
            }
          : null,
      })
    );
  };
  const make = (
    post = async (body: string) => {
      requests++;
      if (mode === 'unavailable') throw new LicenseTransportError(true);
      if (mode === 'replay') return lastToken;
      return (lastToken = signed(body));
    },
    allowNetwork = () => true
  ) => {
    const verifier = createLicenseVerifier(fixture.config);
    const store = createLicenseStore({ verifier, cipher });
    const check = createOnlineLicenseClient({
      verifier,
      post,
      now: () => clock,
      maxAttempts: 1,
    });
    const runtime = createLicenseRuntime({
      config: { ...config, clockRollbackToleranceMs: 60000 },
      store,
      check,
      now: () => clock,
      allowNetwork,
    });
    return { runtime, store, verifier };
  };
  before(async () => {
    worker = await makeWorkerUtils({ connectionString: testUrl });
    await worker.migrate();
  });
  beforeEach(async () => {
    teamId = randomUUID();
    clock = NOW;
    tier = 'PREMIUM';
    revision = 1;
    expiry = Math.floor((NOW + 2 * HOUR) / 1000);
    mode = 'valid';
    lastToken = '';
    requests = 0;
    await prisma.team.create({
      data: { id: teamId, name: 'Online licensing fixture', slug: teamId },
    });
  });
  afterEach(async () => {
    await worker.withPgClient((client) =>
      client.query('SELECT graphile_worker.remove_job($1)', [
        `license-refresh:${teamId}`,
      ])
    );
    await prisma.team.delete({ where: { id: teamId } });
  });
  after(async () => {
    await worker.release();
    await prisma.$disconnect();
  });

  it('renews expiry and changes tier using the same key, visible across processes and restarts', async () => {
    const { runtime, store } = make();
    assert.deepEqual(await runtime.activate(teamId, TEST_KEY), {
      kind: 'updated',
    });
    const observer = make();
    assert.equal((await observer.runtime.entitlement(teamId)).tier, 'PREMIUM');
    clock += HOUR;
    tier = 'ULTIMATE';
    revision = 2;
    expiry += 7200;
    assert.deepEqual(await runtime.refresh(teamId), { kind: 'updated' });
    assert.equal(await store.getKey(teamId), TEST_KEY);
    assert.equal((await observer.runtime.entitlement(teamId)).tier, 'ULTIMATE');
    const restarted = make();
    assert.equal(
      (await restarted.runtime.entitlement(teamId)).expiresAtMs,
      expiry * 1000
    );
    assert.equal(
      (await restarted.store.getState(teamId, 'saas')).snapshot?.verifiedAtMs,
      clock
    );
    assert.equal(requests, 2);
  });
  it('keeps outage grace bounded by the last success and signed expiry', async () => {
    const { runtime, store } = make();
    await runtime.activate(teamId, TEST_KEY);
    clock += HOUR;
    mode = 'unavailable';
    assert.deepEqual(await runtime.refresh(teamId), { kind: 'unavailable' });
    assert.equal((await runtime.entitlement(teamId)).status, 'grace');
    assert.equal(
      (await store.getState(teamId, 'saas')).snapshot?.verifiedAtMs,
      NOW
    );
    clock = NOW + 2 * HOUR;
    assert.equal((await runtime.entitlement(teamId)).status, 'expired');
    await runtime.refresh(teamId);
    assert.equal((await runtime.entitlement(teamId)).tier, 'COMMUNITY');
  });
  it('exhausts outage grace before a later signed expiry, even if the worker stops', async () => {
    expiry = Math.floor((NOW + 10 * HOUR) / 1000);
    const { runtime } = make();
    await runtime.activate(teamId, TEST_KEY);
    mode = 'unavailable';
    clock = NOW + HOUR;
    await runtime.refresh(teamId);
    clock = NOW + 3 * HOUR;
    assert.equal((await runtime.entitlement(teamId)).status, 'grace-exhausted');
  });
  for (const reason of [
    'NOT_ACTIVE',
    'EXPIRED',
    'NOT_FOUND',
    'BINDING_MISMATCH',
    'UNCONFIGURED',
  ] as const) {
    it(`applies signed ${reason} immediately and does not resurrect it on outage`, async () => {
      const { runtime, store } = make();
      await runtime.activate(teamId, TEST_KEY);
      mode = reason;
      assert.deepEqual(await runtime.refresh(teamId, true), {
        kind: 'denied',
        reason,
      });
      assert.equal((await runtime.entitlement(teamId)).tier, 'COMMUNITY');
      mode = 'unavailable';
      await runtime.refresh(teamId, true);
      assert.equal((await runtime.entitlement(teamId)).tier, 'COMMUNITY');
      const state = await store.getState(teamId, 'saas');
      assert.equal(
        state.status,
        reason === 'NOT_ACTIVE'
          ? 'revoked'
          : reason === 'EXPIRED'
            ? 'expired'
            : 'invalid'
      );
      mode = 'valid';
      revision++;
      await runtime.refresh(teamId, true);
      assert.equal((await runtime.entitlement(teamId)).tier, 'PREMIUM');
    });
  }
  it('rejects replay and forged denial without advancing the successful check or revoking the license', async () => {
    const { runtime, store } = make();
    await runtime.activate(teamId, TEST_KEY);
    mode = 'replay';
    clock += HOUR;
    assert.deepEqual(await runtime.refresh(teamId), { kind: 'unavailable' });
    assert.equal(
      (await store.getState(teamId, 'saas')).snapshot?.verifiedAtMs,
      NOW
    );
    assert.deepEqual(
      await store.refreshOnline(
        teamId,
        'saas',
        async () => ({ kind: 'denied', reason: 'NOT_ACTIVE' }),
        {
          checkIntervalMs: HOUR,
          transactionTimeoutMs: 5000,
          force: true,
          now: () => clock,
        }
      ),
      { kind: 'unavailable' }
    );
    assert.equal((await store.getState(teamId, 'saas')).status, 'verified');
  });
  it('preserves the active license and version after failed replacement', async () => {
    const { runtime, store } = make();
    await runtime.activate(teamId, TEST_KEY);
    const before = await store.getSummary(teamId, 'saas');
    const version = await store.getVersion(teamId);
    mode = 'NOT_FOUND';
    assert.equal(
      (await runtime.activate(teamId, 'invalid-candidate')).kind,
      'denied'
    );
    mode = 'unavailable';
    assert.equal(
      (await runtime.activate(teamId, 'unreachable-candidate')).kind,
      'unavailable'
    );
    assert.deepEqual(await store.getSummary(teamId, 'saas'), before);
    assert.equal(await store.getVersion(teamId), version);
    assert.equal(await store.getKey(teamId), TEST_KEY);
  });
  it('replaces an expired pre-December proof and still prevents revision rollback', async () => {
    const previousLicense = {
      ...fixture.license,
      teamId,
      revision: 2,
      expiresAt: expiry,
    };
    const storedToken = fixture.token(
      fixture.online({
        accountId: '6',
        exp: expiry,
        request: { teamId, hostingType: 'saas' },
        license: previousLicense,
      })
    );
    await prisma.teamLicense.create({
      data: {
        teamId,
        source: 'ONLINE',
        keyCiphertext: cipher.encrypt(TEST_KEY, teamId, 'license-key'),
        verifiedToken: cipher.encrypt(storedToken, teamId, 'license-proof'),
        verifiedAt: new Date(NOW),
        lastAuthoritativeStatus: 'VERIFIED',
        refreshUnavailable: true,
        version: 2,
      },
    });
    clock = NOW + 3 * HOUR;
    expiry = Math.floor(clock / 1000) + 3600;

    const { runtime, store } = make();
    assert.equal((await runtime.status(teamId)).status, 'invalid');
    await assert.rejects(runtime.activate(teamId, TEST_KEY), LicenseDataError);
    assert.equal(await store.getVersion(teamId), 2);
    assert.equal(await store.getKey(teamId), TEST_KEY);

    const replacementKey = 'replacement-test-key';
    const replacement = make(async (body) =>
      signed(body, 'valid', 'replacement-license-id')
    );
    assert.deepEqual(
      await replacement.runtime.activate(teamId, replacementKey),
      { kind: 'updated' }
    );
    assert.equal((await replacement.runtime.status(teamId)).status, 'verified');
    assert.equal(await store.getVersion(teamId), 3);
    assert.equal(await store.getKey(teamId), replacementKey);
    assert.equal(
      (await store.getSummary(teamId, 'saas'))?.licenseId,
      'replacement-license-id'
    );
  });
  for (const oldResult of ['valid', 'NOT_ACTIVE', 'unavailable'] as const) {
    it(`ignores in-flight ${oldResult} after activation and prevents concurrent refresh across clients`, async () => {
      const initial = make();
      await initial.runtime.activate(teamId, TEST_KEY);
      const entered = deferred();
      const release = deferred();
      const old = make(async (body) => {
        entered.resolve();
        await release.promise;
        if (oldResult === 'unavailable') throw new LicenseTransportError(true);
        return signed(body, oldResult);
      });
      const pending = old.runtime.refresh(teamId, true);
      await entered.promise;
      try {
        assert.deepEqual(await make().runtime.refresh(teamId, true), {
          kind: 'busy',
        });
        tier = 'ULTIMATE';
        revision++;
        assert.deepEqual(
          await initial.runtime.activate(teamId, 'replacement-test-key'),
          { kind: 'updated' }
        );
      } finally {
        release.resolve();
      }
      assert.deepEqual(await pending, { kind: 'superseded' });
      assert.equal(await initial.store.getKey(teamId), 'replacement-test-key');
      assert.equal((await make().runtime.entitlement(teamId)).tier, 'ULTIMATE');
    });
  }
  it('cannot overwrite a concurrently created first license', async () => {
    const entered = deferred();
    const release = deferred();
    const slow = make(async (body) => {
      entered.resolve();
      await release.promise;
      return signed(body);
    });
    const pending = slow.runtime.activate(teamId, 'old-first-key');
    await entered.promise;
    try {
      await make().runtime.activate(teamId, 'new-first-key');
    } finally {
      release.resolve();
    }
    assert.deepEqual(await pending, { kind: 'superseded' });
    assert.equal(await make().store.getKey(teamId), 'new-first-key');
  });
  it('skips disabled and offline refresh without outbound requests or state changes', async () => {
    const { store, verifier } = make();
    const claims = fixture.offline({
      license: { ...fixture.license, teamId, hostingType: 'selfhosted' },
    });
    const token = fixture.token(claims, {
      header: { ...fixture.header, typ: 'unicis-license-offline+jwt' },
    });
    await store.save({
      teamId,
      grant: verifier.verifyOffline(token, {
        teamId,
        hostingType: 'selfhosted',
        nowMs: clock,
      }),
    });
    assert.deepEqual(await make().runtime.refresh(teamId, true), {
      kind: 'skipped',
    });
    assert.deepEqual(
      await make(undefined, () => false).runtime.refresh(teamId, true),
      { kind: 'disabled' }
    );
    assert.deepEqual(
      await make(undefined, () => false).runtime.activate(teamId, TEST_KEY),
      { kind: 'disabled' }
    );
    assert.equal(
      (await store.listOnline()).some((row) => row.teamId === teamId),
      false
    );
    assert.equal(requests, 0);
  });
  it('keeps a durable queue cooldown across dispatcher restarts after outage', async () => {
    const { runtime } = make();
    await runtime.activate(teamId, TEST_KEY);
    mode = 'unavailable';
    clock += HOUR;
    const helpers = {
      addJob: worker.addJob,
      logger: worker.logger,
    } as unknown as JobHelpers;
    const tasks = createLicenseTasks(
      () => runtime,
      () => true,
      () => clock
    );
    await tasks.refresh({ teamId }, helpers);
    const restarted = createLicenseTasks(
      () => make().runtime,
      () => true,
      () => clock
    );
    await restarted.schedule({}, helpers);
    const {
      rows: [job],
    } = await worker.withPgClient((client) =>
      client.query<{ run_at: Date; payload: unknown }>(
        'SELECT run_at, payload FROM graphile_worker._private_jobs WHERE key = $1',
        [`license-refresh:${teamId}`]
      )
    );
    assert.equal(job.run_at.getTime(), clock + HOUR);
    assert.deepEqual(job.payload, { teamId });
  });
});
