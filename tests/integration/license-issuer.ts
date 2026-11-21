import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:https';
import { request as httpRequest } from 'node:http';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { it } from 'node:test';
import type { NextApiRequest } from 'next';
import type { JobHelpers } from 'graphile-worker';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseStore } from '@/models/license';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicensePost } from '@/lib/licensing/transport';
import { createOnlineLicenseClient } from '@/lib/licensing/online';
import { createLicenseRuntime } from '@/lib/licensing/runtime';
import { createLicenseManagementHandlers } from '@/lib/licensing/management';
import { createLicenseTasks } from '@/workers/tasks/license-refresh';
import { createMockRes } from '../../__tests__/helpers/mockReqRes';

// Opt-in test against the ACTUAL modified issuer source and isolated MySQL.
// Ordinary integration runs skip it; there is no production-service fallback.
const source = process.env.LICENSEGATE_SOURCE_PATH;
it(
  'management API → HTTPS → modified issuer/MySQL → signed proof → platform/PostgreSQL',
  { skip: !source, timeout: 90000 },
  async (t) => {
    const pgUrl = process.env.LICENSEGATE_TEST_DATABASE_URL;
    if (
      !pgUrl ||
      pgUrl !== process.env.DATABASE_URL ||
      new URL(pgUrl).hostname !== '127.0.0.1' ||
      !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(pgUrl).pathname)
    )
      throw new Error('Matching disposable platform database URLs required');
    const teamId = randomUUID(),
      otherTeamId = randomUUID(),
      userId = randomUUID();
    const audits: unknown[] = [];
    let clock = Date.now();
    const child = fork('tests/helpers/license-issuer.cjs', [], {
      env: {
        ...process.env,
        LICENSEGATE_TEST_TEAM_ID: teamId,
        LICENSEGATE_TEST_SELFHOSTED_TEAM_ID: otherTeamId,
      },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      execArgv: [],
    });
    const tls = createServer({
      cert: readFileSync('__tests__/fixtures/licensing/tls-cert.pem'),
      key: readFileSync('__tests__/fixtures/licensing/tls-key.pem'),
    });
    let outage = false,
      issuerRequests = 0;
    try {
      const info = await new Promise<{
        port: number;
        accountId: string;
        issuer: string;
        publicKeys: Record<string, string>;
        licenseId: number;
        onlineKey: string;
        selfhostedKey: string;
        otherHostedKey: string;
      }>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Issuer startup timed out')),
          30000
        );
        child.once('exit', () => {
          clearTimeout(timer);
          reject(new Error('Issuer exited before startup'));
        });
        child.once('message', (message) => {
          clearTimeout(timer);
          if (typeof message !== 'object' || !message || 'error' in message)
            reject(new Error('Issuer startup failed'));
          else resolve(message as Parameters<typeof resolve>[0]);
        });
      });
      tls.on('request', (req, res) => {
        issuerRequests++;
        if (outage) {
          res.statusCode = 503;
          res.end();
          return;
        }
        const upstream = httpRequest(
          {
            hostname: '127.0.0.1',
            port: info.port,
            path: req.url,
            method: req.method,
            headers: { 'Content-Type': 'application/json' },
          },
          (response) => {
            res.writeHead(response.statusCode ?? 503, response.headers);
            response.pipe(res);
          }
        );
        upstream.on('error', () => {
          res.statusCode = 503;
          res.end();
        });
        req.pipe(upstream);
      });
      tls.listen(0, '127.0.0.1');
      await once(tls, 'listening');
      const address = tls.address();
      assert.ok(address && typeof address !== 'string');
      const origin = `https://127.0.0.1:${address.port}`;
      const cert = readFileSync('__tests__/fixtures/licensing/tls-cert.pem');
      const verifier = createLicenseVerifier(info);
      const store = createLicenseStore({
        verifier,
        cipher: createLicenseCipher({
          activeKeyId: 'ephemeral',
          keys: { ephemeral: randomBytes(32).toString('base64') },
        }),
      });
      const makeRuntime = (
        hostingType: 'saas' | 'selfhosted',
        checkIntervalMs = 60000
      ) =>
        createLicenseRuntime({
          store,
          check: createOnlineLicenseClient({
            accountId: info.accountId,
            verifier,
            maxAttempts: 1,
            post: createLicensePost(origin, 3000, (options, callback) =>
              request({ ...options, ca: cert }, callback)
            ),
          }),
          config: {
            clockRollbackToleranceMs: 60000,
            hostingType,
            baseUrl: origin,
            policy: { checkIntervalMs, gracePeriodMs: 3600000 },
            timeoutMs: 3000,
            maxAttempts: 1,
            transactionTimeoutMs: 10000,
          },
          allowNetwork: () => true,
        });
      const runtime = makeRuntime('saas');
      await prisma.user.create({
        data: {
          id: userId,
          email: `${userId}@issuer-test.example.invalid`,
          name: 'Disposable administrator',
        },
      });
      for (const id of [teamId, otherTeamId])
        await prisma.team.create({
          data: { id, slug: id, name: 'Disposable issuer team' },
        });
      await prisma.teamMember.create({
        data: { teamId, userId, role: 'ADMIN' },
      });
      const makeHandlers = (runtime: ReturnType<typeof makeRuntime>) =>
        createLicenseManagementHandlers({
          // Fixture authentication only; production route wiring to getSession is
          // covered by Jest. Membership/role are real current PostgreSQL queries.
          getSession: async () => ({ user: { id: userId } }),
          findMembership: (userId, slug) =>
            prisma.teamMember.findFirst({
              where: { userId, team: { slug } },
              select: { teamId: true, role: true },
            }),
          getRuntime: () => runtime,
          appUrl: () => 'https://platform.example.test',
          now: () => clock,
          audit: (event) => {
            audits.push(event);
          },
        });
      const handlers = makeHandlers(runtime);
      const call = async (
        action: 'status' | 'activate' | 'recheck',
        key = info.onlineKey,
        slug = teamId,
        selectedHandlers = handlers
      ) => {
        clock += 60001; // Separate operator actions; rate boundaries are unit-tested.
        const req = Object.assign(
          Readable.from([
            Buffer.from(
              JSON.stringify(action === 'activate' ? { licenseKey: key } : {})
            ),
          ]),
          {
            method: action === 'status' ? 'GET' : 'POST',
            query: { slug },
            headers: {
              origin: 'https://platform.example.test',
              'content-type': 'application/json',
              'x-unicis-license-request': '1',
            },
          }
        ) as unknown as NextApiRequest;
        const res = createMockRes();
        await (
          action === 'recheck'
            ? selectedHandlers.recheck
            : selectedHandlers.license
        )(req, res);
        return { status: res._getStatusCode(), body: res._getBody() };
      };
      const updateIssuer = async (patch: object) => {
        const response = await fetch(
          `http://127.0.0.1:${info.port}/admin/licenses/${info.licenseId}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              authorization: 'TEST_ONLY_STAGE7_ADMIN',
            },
            body: JSON.stringify(patch),
          }
        );
        assert.equal(response.status, 200, 'Issuer admin update failed');
      };
      await t.test(
        'Community status does not contact the issuer; another team stays inaccessible',
        async () => {
          const result = await call('status');
          assert.equal(result.body.data.effectiveTier, 'COMMUNITY');
          assert.equal((await call('status', '', otherTeamId)).status, 403);
          assert.equal(issuerRequests, 0);
        }
      );
      await t.test(
        'activates a real signed Premium response and returns only safe metadata',
        async () => {
          const result = await call('activate');
          assert.equal(result.status, 200);
          assert.equal(result.body.data.effectiveTier, 'PREMIUM');
          assert.equal(result.body.data.keyLast4, info.onlineKey.slice(-4));
          assert.ok(!JSON.stringify(result.body).includes(info.onlineKey));
          assert.ok(!JSON.stringify(result.body).includes('verifiedToken'));
        }
      );
      await t.test(
        'same-key renewal and tier update appear through the ADMIN recheck API',
        async () => {
          const expiry = new Date(
            Math.floor(Date.now() / 1000) * 1000 + 172800000
          ).toISOString();
          await updateIssuer({
            expirationDate: expiry,
            unicisEntitlement: {
              teamId,
              hostingType: 'saas',
              tier: 'ULTIMATE',
            },
          });
          const result = await call('recheck');
          assert.equal(result.status, 200);
          assert.equal(result.body.data.effectiveTier, 'ULTIMATE');
          assert.equal(result.body.data.licenseExpiresAt, expiry);
        }
      );
      await t.test(
        'the scheduled refresh task picks up a same-key renewal from the real issuer',
        async () => {
          const expiry = new Date(
            Math.floor(Date.now() / 1000) * 1000 + 259200000
          ).toISOString();
          await updateIssuer({ expirationDate: expiry });
          const jobs: unknown[][] = [];
          const helpers = {
            addJob: async (...args: unknown[]) => {
              jobs.push(args);
            },
            logger: { warn: () => {} },
          } as unknown as JobHelpers;
          // A millisecond interval keeps this isolated task test fast. Production
          // durations still come from the explicit validated runtime settings.
          await createLicenseTasks(
            () => makeRuntime('saas', 1),
            () => true
          ).refresh({ teamId }, helpers);
          assert.equal((await runtime.status(teamId)).licenseExpiresAt, expiry);
          assert.equal(jobs.length, 1);
        }
      );
      await t.test(
        'invalid and cross-hosting replacement candidates preserve the accepted key/proof',
        async () => {
          const previous = await store.getVersion(teamId);
          assert.equal(
            (await call('activate', 'TEST_ONLY_MISSING')).status,
            422
          );
          assert.equal(
            (await call('activate', info.selfhostedKey)).status,
            422
          );
          assert.equal(await store.getVersion(teamId), previous);
          assert.equal(
            (await runtime.status(teamId)).effectiveTier,
            'ULTIMATE'
          );
        }
      );
      await t.test(
        'real issuer revocation commits before a later outage, which cannot restore paid access',
        async () => {
          await updateIssuer({ active: false });
          assert.equal((await call('recheck')).status, 422);
          assert.equal((await runtime.status(teamId)).status, 'revoked');
          outage = true;
          assert.equal((await call('recheck')).status, 503);
          assert.equal(
            (await runtime.status(teamId)).effectiveTier,
            'COMMUNITY'
          );
          outage = false;
        }
      );
      await t.test(
        'restoration and finite expiry are confirmed using the same stored key',
        async () => {
          await updateIssuer({ active: true });
          assert.equal((await call('recheck')).status, 200);
          await updateIssuer({
            expirationDate: new Date(
              Math.floor(Date.now() / 1000) * 1000 - 1000
            ).toISOString(),
          });
          assert.equal((await call('recheck')).status, 422);
          assert.equal((await runtime.status(teamId)).status, 'expired');
        }
      );
      await t.test(
        'activates an online self-hosted team through the same management flow',
        async () => {
          await prisma.teamMember.create({
            data: { teamId: otherTeamId, userId, role: 'ADMIN' },
          });
          const hosted = makeHandlers(makeRuntime('selfhosted'));
          const result = await call(
            'activate',
            info.otherHostedKey,
            otherTeamId,
            hosted
          );
          assert.equal(result.status, 200);
          assert.equal(result.body.data.hostingType, 'selfhosted');
          assert.equal(result.body.data.effectiveTier, 'PREMIUM');
          assert.equal(result.body.data.source, 'ONLINE');
        }
      );
      await t.test(
        'current database role revocation blocks management before any issuer call',
        async () => {
          await prisma.teamMember.update({
            where: { teamId_userId: { teamId, userId } },
            data: { role: 'MEMBER' },
          });
          const count = issuerRequests;
          assert.equal((await call('recheck')).status, 403);
          assert.equal(issuerRequests, count);
          const log = JSON.stringify(audits);
          assert.ok(!log.includes(info.onlineKey));
          assert.ok(!log.includes(info.selfhostedKey));
        }
      );
    } finally {
      tls.closeAllConnections();
      if (tls.listening)
        await new Promise<void>((resolve) => tls.close(() => resolve()));
      if (child.connected) child.disconnect();
      if (child.exitCode === null)
        await Promise.race([
          once(child, 'exit'),
          new Promise((resolve) =>
            setTimeout(() => {
              child.kill();
              resolve(null);
            }, 10000).unref()
          ),
        ]);
      await prisma.team.deleteMany({
        where: { id: { in: [teamId, otherTeamId] } },
      });
      await prisma.user.deleteMany({ where: { id: userId } });
      await prisma.$disconnect();
    }
  }
);
