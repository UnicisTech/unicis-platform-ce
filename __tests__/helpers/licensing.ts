import {
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from 'node:crypto';

export const NOW = Date.UTC(2026, 10, 9, 12);
export const SECOND = Math.floor(NOW / 1000);
export const TEAM = 'licensing-test-team';
export const TEST_KEY = 'test-license-key-not-a-customer-credential';
export const nonce = () => randomBytes(32).toString('base64url');

// Keys exist only in this test process. Nothing here comes from the live issuer.
export const signingFixture = () => {
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey
    .export({ format: 'pem', type: 'spki' })
    .toString();
  const header = {
    alg: 'Ed25519',
    kid: 'test-signing-1',
    typ: 'unicis-license-online+jwt',
  };
  const config = {
    issuer: 'https://issuer.example.test',
    accountId: '5',
    publicKeys: { [header.kid]: publicKey },
  };
  const license = {
    id: 'test-license-id',
    revision: 1,
    teamId: TEAM,
    hostingType: 'saas' as const,
    tier: 'PREMIUM' as const,
    expiresAt: SECOND + 86400,
  };
  const online = (overrides: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    iss: config.issuer,
    aud: 'unicis-platform',
    accountId: config.accountId,
    purpose: 'online-verification',
    iat: SECOND,
    exp: license.expiresAt,
    jti: 'test-proof-id',
    nonce: nonce(),
    request: { teamId: TEAM, hostingType: 'saas' },
    result: 'VALID',
    license,
    ...overrides,
  });
  const offline = (overrides: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    iss: config.issuer,
    aud: 'unicis-platform',
    accountId: config.accountId,
    purpose: 'offline-license',
    iat: SECOND,
    exp: SECOND + 3600,
    jti: 'test-offline-proof-id',
    license: { ...license, hostingType: 'selfhosted' },
    ...overrides,
  });
  const token = (
    payload: unknown,
    options: {
      header?: Record<string, unknown>;
      rawPayload?: string;
      rawHeader?: string;
      privateKey?: KeyObject;
    } = {}
  ) => {
    const encoded = [
      options.rawHeader ?? JSON.stringify(options.header ?? header),
      options.rawPayload ?? JSON.stringify(payload),
    ]
      .map((value) => Buffer.from(value, 'utf8').toString('base64url'))
      .join('.');
    return `${encoded}.${sign(null, Buffer.from(encoded, 'ascii'), options.privateKey ?? pair.privateKey).toString('base64url')}`;
  };
  const context = (value: { nonce: string }) => ({
    teamId: TEAM,
    hostingType: 'saas' as const,
    nonce: value.nonce,
    licenseKey: TEST_KEY,
    startedAtMs: NOW - 100,
    nowMs: NOW,
  });
  return { ...pair, config, header, license, online, offline, token, context };
};
