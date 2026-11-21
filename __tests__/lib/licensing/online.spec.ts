/** @jest-environment node */
import { randomUUID } from 'node:crypto';
import { NOW, TEAM, TEST_KEY, signingFixture } from '../../helpers/licensing';
import { createOnlineLicenseClient } from '@/lib/licensing/online';
import {
  createLicenseVerifier,
  getVerifiedDenialMaterial,
} from '@/lib/licensing/verification';
import { LicenseDataError } from '@/lib/licensing/encoding';
import {
  LicenseTransportError,
  licenseApiOrigin,
} from '@/lib/licensing/transport';
import {
  licenseNetworkAllowed,
  readLicenseRuntimeConfig,
} from '@/lib/licensing/config';

describe('online license client', () => {
  const fixture = signingFixture();
  const input = {
    teamId: TEAM,
    hostingType: 'saas' as const,
    licenseKey: TEST_KEY,
  };
  const make = (post: (body: string) => Promise<string>, extra = {}) =>
    createOnlineLicenseClient({
      accountId: '5',
      verifier: createLicenseVerifier(fixture.config),
      post,
      now: () => NOW,
      ...extra,
    });
  const response = (body: string, extra = {}) => {
    const request = JSON.parse(body);
    return fixture.token(
      fixture.online({
        nonce: request.nonce,
        request: { teamId: request.teamId, hostingType: request.hostingType },
        jti: randomUUID(),
        ...extra,
      })
    );
  };

  it('sends only the versioned request and accepts a fresh signed response', async () => {
    const post = jest.fn(async (body: string) => response(body));
    expect((await make(post)(input)).kind).toBe('valid');
    expect(JSON.parse(post.mock.calls[0][0])).toMatchObject({
      schemaVersion: 1,
      accountId: '5',
      ...input,
    });
    expect(JSON.parse(post.mock.calls[0][0]).nonce).toMatch(/^[\w-]{43}$/);
  });
  it('retries transient failures with a new nonce and bounded backoff', async () => {
    const seen: string[] = [];
    const post = jest.fn(async (body: string) => {
      seen.push(JSON.parse(body).nonce);
      if (seen.length === 1) throw new LicenseTransportError(true);
      return response(body);
    });
    const wait = jest.fn(async () => {});
    expect((await make(post, { wait })(input)).kind).toBe('valid');
    expect(new Set(seen).size).toBe(2);
    expect(wait).toHaveBeenCalledWith(100);
  });
  it('does not retry untrusted responses or expose transport exceptions', async () => {
    for (const post of [
      jest.fn(async () => {
        throw new Error(TEST_KEY);
      }),
      jest.fn(async () => {
        throw new LicenseTransportError(false);
      }),
      jest.fn(async () => 'unsigned-response'),
    ]) {
      expect(await make(post)(input)).toEqual({ kind: 'unavailable' });
      expect(post).toHaveBeenCalledTimes(1);
    }
    const post = jest.fn(async () => {
      throw new LicenseTransportError(true);
    });
    expect(await make(post, { wait: async () => {} })(input)).toEqual({
      kind: 'unavailable',
    });
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('does not accept a previous response as a fresh successful check', async () => {
    let previous = '';
    const client = make(
      async (body) => previous || (previous = response(body))
    );
    expect((await client(input)).kind).toBe('valid');
    expect(await client(input)).toEqual({ kind: 'unavailable' });
  });
  it('provides an unforgeable capability for authenticated denials', async () => {
    const result = await make(async (body) =>
      response(body, {
        result: 'NOT_ACTIVE',
        license: null,
        exp: Math.floor(NOW / 1000) + 60,
      })
    )(input);
    expect(result).toEqual({ kind: 'denied', reason: 'NOT_ACTIVE' });
    if (result.kind !== 'denied') throw new Error('Expected denial');
    expect(getVerifiedDenialMaterial(result)).toMatchObject({
      teamId: TEAM,
      hostingType: 'saas',
    });
    expect(() =>
      getVerifiedDenialMaterial(JSON.parse(JSON.stringify(result)))
    ).toThrow(LicenseDataError);
  });
});

describe('online runtime configuration', () => {
  const env = {
    DEPLOYMENT_MODE: 'saas',
    LICENSEGATE_ALLOW_NETWORK: 'true',
    LICENSEGATE_BASE_URL: 'https://issuer.example.test',
    LICENSE_CHECK_INTERVAL_MIN: '60',
    LICENSE_GRACE_HOURS: '72',
  };
  it('requires explicit timing and rejects invalid or unsafe configuration', () => {
    expect(readLicenseRuntimeConfig(env).policy).toEqual({
      checkIntervalMs: 3600000,
      gracePeriodMs: 259200000,
    });
    for (const extra of [
      { LICENSE_GRACE_HOURS: '' },
      { LICENSE_CHECK_INTERVAL_MIN: undefined },
      { LICENSE_CHECK_INTERVAL_MIN: '0' },
      { LICENSE_HTTP_MAX_ATTEMPTS: '4' },
      { DEPLOYMENT_MODE: 'unknown' },
    ])
      expect(() => readLicenseRuntimeConfig({ ...env, ...extra })).toThrow(
        'Invalid license runtime configuration'
      );
  });
  it('defaults to no outbound requests and permits only an explicit boolean opt-in', () => {
    expect(licenseNetworkAllowed({})).toBe(false);
    expect(licenseNetworkAllowed({ LICENSEGATE_ALLOW_NETWORK: 'false' })).toBe(
      false
    );
    expect(licenseNetworkAllowed({ LICENSEGATE_ALLOW_NETWORK: 'true' })).toBe(
      true
    );
    expect(() =>
      licenseNetworkAllowed({ LICENSEGATE_ALLOW_NETWORK: 'yes' })
    ).toThrow();
  });
  it.each([
    'http://issuer.test',
    'https://user:secret@issuer.test',
    'https://issuer.test/path',
    'https://issuer.test/?key=secret',
    'https://issuer.test/#x',
  ])('rejects unsafe API origins: %s', (origin) => {
    expect(() => licenseApiOrigin(origin)).toThrow(
      'Invalid license API configuration'
    );
  });
});
