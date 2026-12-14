import {
  createHash,
  createPublicKey,
  verify,
  type KeyObject,
} from 'node:crypto';
import { TextDecoder } from 'node:util';
import { z } from 'zod';
import {
  decodeBase64Url,
  LicenseDataError,
  parseLicenseJson,
} from './encoding';
import type {
  HostingType,
  LicenseSource,
  VerifiedLicenseSnapshot,
} from './policy';

const id = z.string().min(1).max(256);
const time = z.number().int().nonnegative().max(253402300799);
const hosting = z.enum(['saas', 'selfhosted']);
const nonceSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const licenseSchema = z
  .object({
    id,
    revision: z.number().int().positive().max(2147483647),
    teamId: id,
    hostingType: hosting,
    tier: z.enum(['PREMIUM', 'ULTIMATE']),
    expiresAt: time,
  })
  .strict();
const common = z
  .object({
    schemaVersion: z.literal(1),
    iss: id,
    aud: z.literal('unicis-platform'),
    iat: time,
    exp: time,
    jti: id,
  })
  .strict();
const requestSchema = z.object({ teamId: id, hostingType: hosting }).strict();
const onlineBase = common.extend({
  purpose: z.literal('online-verification'),
  nonce: nonceSchema,
  request: requestSchema,
});
const denialSchema = z.enum([
  'NOT_FOUND',
  'NOT_ACTIVE',
  'EXPIRED',
  'BINDING_MISMATCH',
  'UNCONFIGURED',
]);
const onlineGrantSchema = onlineBase
  .extend({ result: z.literal('VALID'), license: licenseSchema })
  .strict();
const onlineSchema = z.union([
  onlineGrantSchema,
  onlineBase.extend({ result: denialSchema, license: z.null() }).strict(),
]);
const offlineSchema = common
  .extend({
    purpose: z.literal('offline-license'),
    license: licenseSchema,
  })
  .strict();
const currentSchemas = { ONLINE: onlineSchema, OFFLINE: offlineSchema };
const legacyAccount = {
  accountId: z
    .string()
    .regex(/^[0-9]+$/)
    .max(64),
};
const replacementSchemas = {
  ONLINE: onlineGrantSchema.or(onlineGrantSchema.extend(legacyAccount)),
  OFFLINE: offlineSchema.or(offlineSchema.extend(legacyAccount)),
};
const headerSchema = z
  .object({
    alg: z.literal('Ed25519'),
    kid: z.string().min(1).max(100),
    typ: z.enum(['unicis-license-online+jwt', 'unicis-license-offline+jwt']),
  })
  .strict();

type GrantClaims =
  | z.infer<typeof offlineSchema>
  | Extract<z.infer<typeof onlineSchema>, { result: 'VALID' }>;
export type VerifiedGrant = Readonly<{
  licenseId: string;
  revision: number;
  proofId: string;
  licenseExpiresAtMs: number;
  snapshot: VerifiedLicenseSnapshot;
}>;
const material = new WeakMap<
  VerifiedGrant,
  Readonly<{ token: string; keyHash?: string }>
>();

/** Internal persistence capability. Plain objects and JSON copies are rejected. */
export const getVerifiedGrantMaterial = (grant: VerifiedGrant) => {
  const data = material.get(grant);
  if (!data) throw new LicenseDataError();
  return data;
};

export type VerificationConfig = {
  issuer: string;
  publicKeys: Readonly<Record<string, string>>;
  clockToleranceSeconds?: number;
  maxResponseAgeSeconds?: number;
};
type Context = {
  teamId: string;
  hostingType: HostingType;
  minimumRevision?: { licenseId: string; revision: number };
};
type StoredProofContext = Context & {
  source: LicenseSource;
  verifiedAtMs: number;
};
export type OnlineVerificationContext = Context & {
  nonce: string;
  licenseKey: string;
  startedAtMs: number;
  nowMs?: number;
};
export type VerifiedOnlineResult =
  | { kind: 'valid'; grant: VerifiedGrant }
  | { kind: 'denied'; reason: z.infer<typeof denialSchema> };
export type VerifiedDenial = Extract<VerifiedOnlineResult, { kind: 'denied' }>;
const denials = new WeakMap<
  VerifiedDenial,
  Readonly<{
    teamId: string;
    hostingType: HostingType;
    keyHash: string;
  }>
>();
/** Internal capability: a caller-created denial cannot revoke a stored license. */
export const getVerifiedDenialMaterial = (result: VerifiedDenial) => {
  const value = denials.get(result);
  if (!value) throw new LicenseDataError();
  return value;
};

export const hashLicenseKey = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

export const createLicenseVerifier = (config: VerificationConfig) => {
  const issuer = config.issuer;
  const tolerance = config.clockToleranceSeconds ?? 60;
  const maxAge = config.maxResponseAgeSeconds ?? 60;
  const keys = new Map<string, KeyObject>();
  try {
    id.parse(config.issuer);
    if (
      !Number.isSafeInteger(tolerance) ||
      tolerance < 0 ||
      tolerance > 300 ||
      !Number.isSafeInteger(maxAge) ||
      maxAge <= 0 ||
      maxAge > 300
    )
      throw new LicenseDataError();
    for (const [kid, pem] of Object.entries(config.publicKeys)) {
      if (
        !kid ||
        kid.length > 100 ||
        !pem.startsWith('-----BEGIN PUBLIC KEY-----')
      )
        throw new LicenseDataError();
      const key = createPublicKey(pem);
      if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519')
        throw new LicenseDataError();
      keys.set(kid, key);
    }
    if (!keys.size) throw new LicenseDataError();
  } catch {
    throw new Error('Invalid license verification configuration');
  }

  const decode = (
    token: string,
    source: LicenseSource,
    schemas: typeof currentSchemas | typeof replacementSchemas = currentSchemas
  ) => {
    try {
      if (typeof token !== 'string' || token.length > 32768)
        throw new LicenseDataError();
      const segments = token.split('.');
      if (segments.length !== 3) throw new LicenseDataError();
      const utf8 = new TextDecoder('utf-8', { fatal: true });
      const header = headerSchema.parse(
        parseLicenseJson(utf8.decode(decodeBase64Url(segments[0])))
      );
      const expectedType =
        source === 'ONLINE'
          ? 'unicis-license-online+jwt'
          : 'unicis-license-offline+jwt';
      const key = keys.get(header.kid);
      const signature = decodeBase64Url(segments[2]);
      if (
        header.typ !== expectedType ||
        !key ||
        signature.length !== 64 ||
        !verify(
          null,
          Buffer.from(`${segments[0]}.${segments[1]}`, 'ascii'),
          key,
          signature
        )
      )
        throw new LicenseDataError();
      const value = parseLicenseJson(utf8.decode(decodeBase64Url(segments[1])));
      const claims = schemas[source].parse(value);
      if (claims.iss !== issuer || claims.exp <= claims.iat)
        throw new LicenseDataError();
      return claims;
    } catch {
      throw new LicenseDataError();
    }
  };
  const checkTime = (
    claims: z.infer<typeof common>,
    atMs: number,
    fresh: boolean,
    startMs?: number
  ) => {
    if (
      !Number.isSafeInteger(atMs) ||
      atMs < 0 ||
      atMs >= claims.exp * 1000 ||
      claims.iat * 1000 > atMs + tolerance * 1000 ||
      (fresh && atMs - claims.iat * 1000 > maxAge * 1000) ||
      (startMs !== undefined &&
        (!Number.isSafeInteger(startMs) ||
          startMs < 0 ||
          atMs < startMs ||
          atMs - startMs > maxAge * 1000 ||
          claims.iat * 1000 < startMs - tolerance * 1000))
    )
      throw new LicenseDataError();
  };
  const grant = (
    token: string,
    claims: GrantClaims,
    source: LicenseSource,
    context: Context,
    atMs: number,
    keyHash?: string
  ): VerifiedGrant => {
    const license = claims.license;
    if (
      !context.teamId ||
      license.teamId !== context.teamId ||
      license.hostingType !== context.hostingType ||
      (source === 'OFFLINE' && context.hostingType !== 'selfhosted') ||
      claims.exp > license.expiresAt ||
      (source === 'ONLINE' && claims.exp !== license.expiresAt) ||
      (context.minimumRevision?.licenseId === license.id &&
        license.revision < context.minimumRevision.revision)
    )
      throw new LicenseDataError();
    const value = Object.freeze({
      licenseId: license.id,
      revision: license.revision,
      proofId: claims.jti,
      licenseExpiresAtMs: license.expiresAt * 1000,
      snapshot: Object.freeze({
        teamId: license.teamId,
        hostingType: license.hostingType,
        source,
        tier: license.tier,
        expiresAtMs: claims.exp * 1000,
        verifiedAtMs: atMs,
      }),
    });
    material.set(value, Object.freeze({ token, keyHash }));
    return value;
  };
  const restoreStoredGrant = (
    token: string,
    context: StoredProofContext,
    schemas: typeof currentSchemas | typeof replacementSchemas = currentSchemas
  ): VerifiedGrant => {
    if (context.source !== 'ONLINE' && context.source !== 'OFFLINE')
      throw new LicenseDataError();
    const claims = decode(token, context.source, schemas);
    if (
      claims.purpose === 'online-verification' &&
      (claims.result !== 'VALID' ||
        claims.request.teamId !== context.teamId ||
        claims.request.hostingType !== context.hostingType)
    )
      throw new LicenseDataError();
    // Validate at the original acceptance time. Access policy handles current expiry.
    checkTime(claims, context.verifiedAtMs, context.source === 'ONLINE');
    return grant(token, claims, context.source, context, context.verifiedAtMs);
  };
  const usedNonces = new Map<string, number>();

  return {
    verifyOnline(
      token: string,
      context: OnlineVerificationContext
    ): VerifiedOnlineResult {
      const claims = decode(token, 'ONLINE');
      const now = context.nowMs ?? Date.now();
      if (
        claims.purpose !== 'online-verification' ||
        !context.teamId ||
        claims.nonce !== context.nonce ||
        decodeBase64Url(context.nonce).length !== 32 ||
        claims.request.teamId !== context.teamId ||
        claims.request.hostingType !== context.hostingType ||
        !Number.isSafeInteger(context.startedAtMs) ||
        typeof context.licenseKey !== 'string' ||
        !context.licenseKey ||
        Buffer.byteLength(context.licenseKey, 'utf8') > 1024
      )
        throw new LicenseDataError();
      checkTime(claims, now, true, context.startedAtMs);
      for (const [nonce, expiry] of usedNonces)
        if (expiry <= now) usedNonces.delete(nonce);
      if (usedNonces.has(context.nonce) || usedNonces.size >= 10000)
        throw new LicenseDataError();
      if (claims.result !== 'VALID') {
        if (claims.exp > claims.iat + maxAge) throw new LicenseDataError();
        usedNonces.set(context.nonce, now + (maxAge + tolerance) * 1000);
        const result = Object.freeze({
          kind: 'denied' as const,
          reason: claims.result,
        });
        denials.set(
          result,
          Object.freeze({
            teamId: context.teamId,
            hostingType: context.hostingType,
            keyHash: hashLicenseKey(context.licenseKey),
          })
        );
        return result;
      }
      const verified = grant(
        token,
        claims,
        'ONLINE',
        context,
        now,
        hashLicenseKey(context.licenseKey)
      );
      usedNonces.set(context.nonce, now + (maxAge + tolerance) * 1000);
      return { kind: 'valid', grant: verified };
    },
    verifyOffline(
      token: string,
      context: Context & { nowMs?: number }
    ): VerifiedGrant {
      const claims = decode(token, 'OFFLINE');
      if (claims.purpose !== 'offline-license') throw new LicenseDataError();
      const now = context.nowMs ?? Date.now();
      checkTime(claims, now, false);
      return grant(token, claims, 'OFFLINE', context, now);
    },
    restore(token: string, context: StoredProofContext): VerifiedGrant {
      return restoreStoredGrant(token, context);
    },
    readReplacementBaseline(token: string, context: StoredProofContext) {
      // The legacy signed field is accepted only for the revision and replay
      // checks on an existing encrypted row. This method exposes no grant.
      const { licenseId, revision, proofId } = restoreStoredGrant(
        token,
        context,
        replacementSchemas
      );
      return { licenseId, revision, proofId };
    },
  };
};

export type LicenseVerifier = ReturnType<typeof createLicenseVerifier>;
