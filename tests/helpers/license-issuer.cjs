// Optional cross-repository test child. It reads the supplied issuer checkout;
// writes only to its guarded disposable MySQL DB and a temporary signing folder.
const path = require('node:path');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { generateKeyPairSync } = require('node:crypto');
const source = process.env.LICENSEGATE_SOURCE_PATH;
const url = process.env.LICENSEGATE_TEST_MYSQL_URL;
if (!source || !path.isAbsolute(source) || !url)
  throw new Error('Explicit issuer test configuration required');
const parsed = new URL(url);
if (
  parsed.protocol !== 'mysql:' ||
  parsed.hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(parsed.pathname)
)
  throw new Error('Only a disposable loopback issuer database is allowed');
const backend = path.join(source, 'backend');
require(path.join(backend, 'node_modules/ts-node')).register({
  project: path.join(backend, 'tsconfig.json'),
  transpileOnly: true,
});
const owner = 700007;
const folder = mkdtempSync(path.join(tmpdir(), 'unicis-issuer-e2e-'));
const keys = generateKeyPairSync('ed25519');
const privatePath = path.join(folder, 'key.pem');
writeFileSync(
  privatePath,
  keys.privateKey.export({ format: 'pem', type: 'pkcs8' }),
  { mode: 0o600 }
);
Object.assign(process.env, {
  DATABASE_URL: url,
  NODE_ENV: 'test',
  CORS_ORIGIN: 'http://localhost',
  JWT_SECRET: 'TEST_ONLY_EPHEMERAL_SECRET',
  GOOGLE_AUTH_CLIENT_ID: 'disabled',
  HEX_USER_ID_OFFSET: '0',
  UNICIS_ONLINE_ENABLED: 'true',
  UNICIS_ACCOUNT_ID: String(owner),
  UNICIS_ISSUER: 'https://issuer.example.test',
  UNICIS_SIGNING_KEY_ID: 'stage7-test-only',
  UNICIS_SIGNING_PRIVATE_KEY_FILE: privatePath,
  UNICIS_MAX_RESPONSE_AGE_SECONDS: '60',
});
const { prisma } = require(path.join(backend, 'src/prisma'));
const { createApp } = require(path.join(backend, 'src/app'));
const { LicenseService } = require(
  path.join(backend, 'src/controller/license.controller')
);
const service = new LicenseService();
let server,
  owned = false;
const shutdown = async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  if (owned) await prisma.user.delete({ where: { id: owner } });
  await prisma.$disconnect();
  rmSync(folder, { force: true, recursive: true });
};
process.once('disconnect', () => {
  void shutdown().finally(() => process.exit());
});
(async () => {
  if (await prisma.user.count({ where: { id: owner } }))
    throw new Error('Test issuer owner already exists');
  await prisma.user.create({
    data: {
      id: owner,
      email: 'stage7-issuer@example.invalid',
      isEmailVerified: true,
      rsaPublicKey: 'TEST_ONLY_UNUSED_NATIVE_RSA_PUBLIC',
      rsaPrivateKey: 'TEST_ONLY_UNUSED_NATIVE_RSA_PRIVATE',
    },
  });
  owned = true;
  await prisma.apiKey.create({
    data: {
      userId: owner,
      key: 'TEST_ONLY_STAGE7_ADMIN',
      name: 'Disposable test admin',
    },
  });
  const paid = async (
    hostingType,
    teamId = process.env.LICENSEGATE_TEST_TEAM_ID,
    suffix = hostingType
  ) =>
    service.create({
      userId: owner,
      license: {
        name: 'Stage 7 disposable fixture',
        notes: 'TEST ONLY',
        active: true,
        licenseKey: `TEST_ONLY_STAGE7_${suffix}`,
        expirationDate: new Date(
          Math.floor(Date.now() / 1000) * 1000 + 86400000
        ),
        unicisEntitlement: {
          teamId,
          hostingType,
          tier: 'PREMIUM',
        },
      },
    });
  const online = await paid('saas'),
    selfhosted = await paid('selfhosted'),
    otherHosted = await paid(
      'selfhosted',
      process.env.LICENSEGATE_TEST_SELFHOSTED_TEAM_ID,
      'other_hosted'
    );
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  process.send({
    port: server.address().port,
    accountId: String(owner),
    issuer: process.env.UNICIS_ISSUER,
    publicKeys: {
      'stage7-test-only': keys.publicKey
        .export({ type: 'spki', format: 'pem' })
        .toString(),
    },
    licenseId: online.id,
    onlineKey: online.licenseKey,
    selfhostedKey: selfhosted.licenseKey,
    otherHostedKey: otherHosted.licenseKey,
  });
})().catch(async () => {
  process.send?.({ error: 'Isolated issuer startup failed' });
  await shutdown();
  process.exit(1);
});
