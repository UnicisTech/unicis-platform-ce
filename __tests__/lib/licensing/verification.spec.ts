/** @jest-environment node */
import { generateKeyPairSync } from 'node:crypto';
import {
  NOW,
  SECOND,
  TEAM,
  signingFixture,
  nonce,
} from '../../helpers/licensing';
import {
  createLicenseVerifier,
  getVerifiedGrantMaterial,
} from '@/lib/licensing/verification';
import {
  decodeBase64Url,
  LicenseDataError,
  parseLicenseJson,
} from '@/lib/licensing/encoding';
import { readLicenseVerificationConfig } from '@/lib/licensing/config';
import { resolveEntitlement } from '@/lib/licensing/policy';

describe('signed license verification', () => {
  const fixture = signingFixture();
  const { online, offline, token, context, license, header, config } = fixture;
  const verifier = () => createLicenseVerifier(config);

  it.each(['PREMIUM', 'ULTIMATE'])(
    'authenticates %s using real Ed25519 signatures and millisecond policy state',
    (tier) => {
      const claims = online({ license: { ...license, tier } });
      const proof = token(claims);
      const result = verifier().verifyOnline(proof, context(claims));
      expect(result.kind).toBe('valid');
      if (result.kind !== 'valid') throw new Error('Expected a test grant');
      expect(result.grant.snapshot).toEqual({
        teamId: TEAM,
        hostingType: 'saas',
        source: 'ONLINE',
        tier,
        verifiedAtMs: NOW,
        expiresAtMs: license.expiresAt * 1000,
      });
      expect(Object.isFrozen(result.grant)).toBe(true);
      expect(Object.isFrozen(result.grant.snapshot)).toBe(true);
      expect(JSON.stringify(result.grant)).not.toContain(proof);
      expect(() =>
        getVerifiedGrantMaterial(JSON.parse(JSON.stringify(result.grant)))
      ).toThrow(LicenseDataError);
    }
  );

  it('rejects changed payloads, wrong signing keys, and malformed signatures', () => {
    const claims = online();
    const proof = token(claims);
    const [h, p, s] = proof.split('.');
    const modified = Buffer.from(
      JSON.stringify({ ...claims, license: { ...license, tier: 'ULTIMATE' } })
    ).toString('base64url');
    const other = signingFixture();
    for (const bad of [
      `${h}.${modified}.${s}`,
      `${h}.${p}.${s.slice(1)}`,
      `${proof}=`,
      `${h}.${p}.`,
      token(claims, { privateKey: other.privateKey }),
    ]) {
      expect(() => verifier().verifyOnline(bad, context(claims))).toThrow(
        LicenseDataError
      );
    }
  });

  it.each([
    { alg: 'none' },
    { alg: 'EdDSA' },
    { alg: 'RS256' },
    { kid: 'unknown' },
    { typ: 'JWT' },
    { typ: 'unicis-license-offline+jwt' },
    { jku: 'https://attacker.example/key' },
    { jwk: {} },
    { crit: [] },
    { b64: false },
  ])('rejects untrusted or unsupported protected headers: %p', (override) => {
    const claims = online();
    expect(() =>
      verifier().verifyOnline(
        token(claims, { header: { ...header, ...override } }),
        context(claims)
      )
    ).toThrow(LicenseDataError);
  });

  it.each([
    { schemaVersion: 2 },
    { iss: 'https://wrong.example' },
    { aud: 'other' },
    { accountId: '6' },
    { purpose: 'offline-license' },
    { extra: true },
    { license: null },
    { license: { ...license, teamId: 'other-team' } },
    { license: { ...license, hostingType: 'selfhosted' } },
    { license: { ...license, tier: 'COMMUNITY' } },
    { license: { ...license, tier: 'SUPER' } },
    { license: { ...license, revision: 0 } },
    { license: { ...license, revision: 2147483648 } },
    { license: { ...license, extra: 1 } },
    { license: { ...license, expiresAt: license.expiresAt + 1 } },
    { request: { teamId: 'other-team', hostingType: 'saas' } },
    { request: { teamId: TEAM, hostingType: 'selfhosted' } },
    { exp: SECOND },
    { exp: license.expiresAt + 1 },
    { iat: SECOND + 61 },
    { iat: SECOND - 61 },
    { iat: SECOND + 0.5 },
    { exp: 'later' },
  ])('rejects invalid signed claims: %p', (override) => {
    const claims = online(override);
    expect(() =>
      verifier().verifyOnline(token(claims), context(claims))
    ).toThrow(LicenseDataError);
  });

  it('binds each result to a current, one-use outstanding request', () => {
    const claims = online();
    const proof = token(claims);
    const check = verifier();
    expect(() =>
      check.verifyOnline(proof, { ...context(claims), nonce: nonce() })
    ).toThrow(LicenseDataError);
    expect(() =>
      check.verifyOnline(proof, { ...context(claims), startedAtMs: NOW + 1 })
    ).toThrow(LicenseDataError);
    expect(() =>
      check.verifyOnline(proof, { ...context(claims), startedAtMs: undefined! })
    ).toThrow(LicenseDataError);
    expect(() =>
      check.verifyOnline(proof, {
        ...context(claims),
        startedAtMs: NOW - 60001,
      })
    ).toThrow(LicenseDataError);
    expect(check.verifyOnline(proof, context(claims)).kind).toBe('valid');
    expect(() => check.verifyOnline(proof, context(claims))).toThrow(
      LicenseDataError
    );
    expect(() =>
      verifier().verifyOnline(proof, { ...context(claims), nowMs: NOW + 60001 })
    ).toThrow(LicenseDataError);
  });

  it.each([
    'NOT_FOUND',
    'NOT_ACTIVE',
    'EXPIRED',
    'BINDING_MISMATCH',
    'UNCONFIGURED',
  ])('authenticates %s without ever granting access', (reason) => {
    const claims = online({ result: reason, license: null, exp: SECOND + 60 });
    const check = verifier();
    const proof = token(claims);
    expect(() =>
      check.verifyOnline(proof, { ...context(claims), nonce: nonce() })
    ).toThrow(LicenseDataError);
    expect(check.verifyOnline(proof, context(claims))).toEqual({
      kind: 'denied',
      reason,
    });
    expect(() => check.verifyOnline(proof, context(claims))).toThrow(
      LicenseDataError
    );
    expect(() =>
      verifier().restore(proof, {
        teamId: TEAM,
        hostingType: 'saas',
        source: 'ONLINE',
        verifiedAtMs: NOW,
      })
    ).toThrow(LicenseDataError);
    const long = online({ result: reason, license: null, exp: SECOND + 61 });
    expect(() => verifier().verifyOnline(token(long), context(long))).toThrow(
      LicenseDataError
    );
  });

  it('rejects revision rollback for the same license while allowing replacement', () => {
    const claims = online();
    const proof = token(claims);
    expect(() =>
      verifier().verifyOnline(proof, {
        ...context(claims),
        minimumRevision: { licenseId: license.id, revision: 2 },
      })
    ).toThrow(LicenseDataError);
    expect(
      verifier().verifyOnline(proof, {
        ...context(claims),
        minimumRevision: { licenseId: 'different-license', revision: 2 },
      }).kind
    ).toBe('valid');
  });

  it('revalidates persisted proofs without renewing the historical verification time or expiry', () => {
    const claims = online();
    const proof = token(claims);
    const check = verifier();
    check.verifyOnline(proof, context(claims));
    const restored = check.restore(proof, {
      teamId: TEAM,
      hostingType: 'saas',
      source: 'ONLINE',
      verifiedAtMs: NOW,
    });
    expect(restored.snapshot.verifiedAtMs).toBe(NOW);
    expect(() =>
      check.restore(proof, {
        teamId: TEAM,
        hostingType: 'saas',
        source: 'ONLINE',
        verifiedAtMs: NOW + 60001,
      })
    ).toThrow(LicenseDataError);
    expect(
      resolveEntitlement({
        teamId: TEAM,
        hostingType: 'saas',
        license: { status: 'verified', snapshot: restored.snapshot },
        onlinePolicy: { checkIntervalMs: 3600000, gracePeriodMs: 7200000 },
        nowMs: license.expiresAt * 1000,
      }).tier
    ).toBe('COMMUNITY');
  });

  it('accepts a signed pre-December account ID only when reading the previous proof for replacement', () => {
    const check = verifier();
    const onlineClaims = online({ accountId: '6' });
    const onlineProof = token(onlineClaims);
    const onlineContext = {
      teamId: TEAM,
      hostingType: 'saas',
      source: 'ONLINE',
      verifiedAtMs: NOW,
    } as const;
    expect(() =>
      check.verifyOnline(onlineProof, context(onlineClaims))
    ).toThrow(LicenseDataError);
    expect(() => check.restore(onlineProof, onlineContext)).toThrow(
      LicenseDataError
    );
    expect(check.readReplacementBaseline(onlineProof, onlineContext)).toEqual({
      licenseId: license.id,
      revision: license.revision,
      proofId: onlineClaims.jti,
    });

    const offlineClaims = offline({ accountId: '6' });
    const offlineProof = token(offlineClaims, {
      header: { ...header, typ: 'unicis-license-offline+jwt' },
    });
    const offlineContext = {
      ...onlineContext,
      hostingType: 'selfhosted',
      source: 'OFFLINE',
    } as const;
    expect(() =>
      check.verifyOffline(offlineProof, { ...offlineContext, nowMs: NOW })
    ).toThrow(LicenseDataError);
    expect(() => check.restore(offlineProof, offlineContext)).toThrow(
      LicenseDataError
    );
    expect(check.readReplacementBaseline(offlineProof, offlineContext)).toEqual(
      {
        licenseId: license.id,
        revision: license.revision,
        proofId: offlineClaims.jti,
      }
    );
  });

  it('rejects untrusted, malformed, or incorrectly bound previous proofs during replacement', () => {
    const check = verifier();
    const claims = online({ accountId: '6' });
    const storedContext = {
      teamId: TEAM,
      hostingType: 'saas',
      source: 'ONLINE',
      verifiedAtMs: NOW,
    } as const;
    const proof = token(claims);
    for (const rejectedProof of [
      token(claims, { privateKey: signingFixture().privateKey }),
      token({ ...claims, accountId: 'invalid' }),
      token({ ...claims, accountId: 6 }),
      token({ ...claims, extra: true }),
      token({
        ...claims,
        request: { ...claims.request, teamId: 'other-team' },
      }),
      token({ ...claims, license: { ...license, hostingType: 'selfhosted' } }),
    ]) {
      expect(() =>
        check.readReplacementBaseline(rejectedProof, storedContext)
      ).toThrow(LicenseDataError);
    }
    expect(() =>
      check.readReplacementBaseline(proof, {
        ...storedContext,
        verifiedAtMs: NOW + 60001,
      })
    ).toThrow(LicenseDataError);
  });

  it('uses only explicit trusted public keys and supports overlapping signing-key rotation', () => {
    const next = signingFixture();
    const claims = online();
    const rotated = {
      ...config,
      publicKeys: {
        ...config.publicKeys,
        next: next.config.publicKeys['test-signing-1'],
      },
    };
    const check = createLicenseVerifier(rotated);
    rotated.issuer = 'https://changed-after-construction.example';
    expect(check.verifyOnline(token(claims), context(claims)).kind).toBe(
      'valid'
    );
    const fresh = online();
    const nextProof = token(fresh, {
      header: { ...header, kid: 'next' },
      privateKey: next.privateKey,
    });
    expect(check.verifyOnline(nextProof, context(fresh)).kind).toBe('valid');
    expect(() => verifier().verifyOnline(nextProof, context(fresh))).toThrow(
      LicenseDataError
    );
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString();
    const secret = fixture.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const invalidKeys: Record<string, string>[] = [
      {},
      { key: rsa },
      { key: secret },
    ];
    for (const keys of invalidKeys) {
      expect(() =>
        createLicenseVerifier({ ...config, publicKeys: keys })
      ).toThrow('Invalid license verification configuration');
    }
  });

  it('verifies the shared offline proof component with finite self-hosted grants only', () => {
    const claims = offline();
    const proof = token(claims, {
      header: { ...header, typ: 'unicis-license-offline+jwt' },
    });
    const input = {
      teamId: TEAM,
      hostingType: 'selfhosted' as const,
      nowMs: NOW,
    };
    expect(verifier().verifyOffline(proof, input).snapshot).toMatchObject({
      source: 'OFFLINE',
      expiresAtMs: (SECOND + 3600) * 1000,
    });
    expect(() =>
      verifier().verifyOffline(proof, { ...input, hostingType: 'saas' })
    ).toThrow(LicenseDataError);
    expect(() =>
      verifier().verifyOffline(proof, {
        ...input,
        nowMs: (SECOND + 3600) * 1000,
      })
    ).toThrow(LicenseDataError);
    expect(() => verifier().verifyOnline(proof, context(online()))).toThrow(
      LicenseDataError
    );
    expect(() => verifier().verifyOffline(token(online()), input)).toThrow(
      LicenseDataError
    );
    for (const override of [
      { exp: license.expiresAt + 1 },
      { nonce: nonce() },
      { result: 'VALID' },
    ]) {
      expect(() =>
        verifier().verifyOffline(
          token(offline(override), {
            header: { ...header, typ: 'unicis-license-offline+jwt' },
          }),
          input
        )
      ).toThrow(LicenseDataError);
    }
  });

  it('rejects ambiguous JSON, noncanonical encoding, invalid UTF-8, and excessive input', () => {
    const claims = online();
    const raw = JSON.stringify(claims);
    const duplicate = raw.replace(
      '"revision":1',
      '"revision":1,"revi\\u0073ion":2'
    );
    expect(() =>
      verifier().verifyOnline(
        token(claims, { rawPayload: duplicate }),
        context(claims)
      )
    ).toThrow(LicenseDataError);
    expect(() =>
      verifier().verifyOnline(
        token(claims, {
          rawHeader:
            '{"alg":"none","alg":"Ed25519","kid":"test-signing-1","typ":"unicis-license-online+jwt"}',
        }),
        context(claims)
      )
    ).toThrow(LicenseDataError);
    const proof = token(claims);
    const parts = proof.split('.');
    expect(() =>
      verifier().verifyOnline(
        `${parts[0]}=.${parts[1]}.${parts[2]}`,
        context(claims)
      )
    ).toThrow(LicenseDataError);
    expect(() =>
      verifier().verifyOnline(`${proof}.${parts[2]}`, context(claims))
    ).toThrow(LicenseDataError);
    expect(() =>
      verifier().verifyOnline('x'.repeat(32769), context(claims))
    ).toThrow(LicenseDataError);
    expect(() =>
      verifier().verifyOnline(`_w.${parts[1]}.${parts[2]}`, context(claims))
    ).toThrow(LicenseDataError);
    expect(() => decodeBase64Url('Zh')).toThrow(LicenseDataError);
    expect(() => parseLicenseJson('{"a":{"x":1,"x":2}}')).toThrow(
      LicenseDataError
    );
    expect(() =>
      parseLicenseJson('['.repeat(10) + '0' + ']'.repeat(10))
    ).toThrow(LicenseDataError);
    expect(
      parseLicenseJson('{"a":[{},"\\"",true,null,2],"b":{"a":3}}')
    ).toEqual({ a: [{}, '"', true, null, 2], b: { a: 3 } });
  });

  it('reads server trust configuration lazily with safe validation errors', () => {
    const bundled = readLicenseVerificationConfig({});
    expect(bundled.issuer).toBe('https://licensegate-api.soc.unicis.tech');
    expect(bundled.publicKeys).toHaveProperty('unicis-online-2026-01');
    expect(() => createLicenseVerifier(bundled)).not.toThrow();
    expect(() =>
      readLicenseVerificationConfig({
        LICENSEGATE_BASE_URL: 'https://other.example.test',
      })
    ).toThrow('Invalid license verification configuration');
    expect(
      readLicenseVerificationConfig({
        LICENSEGATE_ISSUER: config.issuer,
        LICENSEGATE_PUBLIC_KEYS: JSON.stringify(config.publicKeys),
      })
    ).toMatchObject({
      issuer: config.issuer,
      maxResponseAgeSeconds: 60,
      clockToleranceSeconds: 60,
    });
    expect(() =>
      readLicenseVerificationConfig({
        LICENSEGATE_PUBLIC_KEYS: 'secret-which-must-not-be-in-errors',
      })
    ).toThrow(/^Invalid license verification configuration$/);
  });
});
