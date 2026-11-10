import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { z } from 'zod';
import {
  decodeBase64Url,
  LicenseDataError,
  parseLicenseJson,
} from './encoding';

const envelopeSchema = z
  .object({
    version: z.literal(1),
    alg: z.literal('A256GCM'),
    kid: z.string().min(1).max(100),
    iv: z.string(),
    ciphertext: z.string(),
    tag: z.string(),
  })
  .strict();
type Purpose = 'license-key' | 'license-proof';
export type LicenseEncryptionConfig = {
  activeKeyId: string;
  keys: Readonly<Record<string, string>>;
};

export const createLicenseCipher = (config: LicenseEncryptionConfig) => {
  const activeKeyId = config.activeKeyId;
  const keys = new Map<string, Buffer>();
  try {
    for (const [kid, encoded] of Object.entries(config.keys)) {
      const key = Buffer.from(encoded, 'base64');
      if (
        !kid ||
        kid.length > 100 ||
        key.length !== 32 ||
        key.toString('base64') !== encoded
      ) {
        throw new Error('Invalid license encryption configuration');
      }
      keys.set(kid, key);
    }
    if (!keys.has(activeKeyId))
      throw new Error('Invalid license encryption configuration');
  } catch {
    throw new Error('Invalid license encryption configuration');
  }
  const aad = (teamId: string, kid: string, purpose: Purpose) => {
    if (
      !teamId ||
      teamId.length > 256 ||
      !['license-key', 'license-proof'].includes(purpose)
    )
      throw new LicenseDataError();
    return Buffer.from(
      JSON.stringify(['unicis-licensing', 1, purpose, teamId, kid]),
      'utf8'
    );
  };
  return {
    encrypt(value: string, teamId: string, purpose: Purpose): string {
      if (
        !value ||
        Buffer.byteLength(value, 'utf8') >
          (purpose === 'license-key' ? 1024 : 32768)
      )
        throw new LicenseDataError();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', keys.get(activeKeyId)!, iv, {
        authTagLength: 16,
      });
      cipher.setAAD(aad(teamId, activeKeyId, purpose));
      const ciphertext = Buffer.concat([
        cipher.update(value, 'utf8'),
        cipher.final(),
      ]);
      return JSON.stringify({
        version: 1,
        alg: 'A256GCM',
        kid: activeKeyId,
        iv: iv.toString('base64url'),
        ciphertext: ciphertext.toString('base64url'),
        tag: cipher.getAuthTag().toString('base64url'),
      });
    },
    decrypt(value: string, teamId: string, purpose: Purpose): string {
      try {
        // Ciphertext of a 32 KiB proof is larger than the proof's input limit.
        if (value.length > 45000) throw new LicenseDataError();
        const envelope = envelopeSchema.parse(parseLicenseJson(value, 45000));
        const key = keys.get(envelope.kid);
        const iv = decodeBase64Url(envelope.iv);
        const tag = decodeBase64Url(envelope.tag);
        if (!key || iv.length !== 12 || tag.length !== 16)
          throw new LicenseDataError();
        const decipher = createDecipheriv('aes-256-gcm', key, iv, {
          authTagLength: 16,
        });
        decipher.setAAD(aad(teamId, envelope.kid, purpose));
        decipher.setAuthTag(tag);
        const bytes = Buffer.concat([
          decipher.update(decodeBase64Url(envelope.ciphertext)),
          decipher.final(),
        ]);
        const plaintext = new TextDecoder('utf-8', { fatal: true }).decode(
          bytes
        );
        if (
          !plaintext ||
          bytes.length > (purpose === 'license-key' ? 1024 : 32768)
        )
          throw new LicenseDataError();
        return plaintext;
      } catch {
        throw new LicenseDataError();
      }
    },
  };
};
export type LicenseCipher = ReturnType<typeof createLicenseCipher>;

export const readLicenseEncryptionConfig = (
  env: Readonly<Record<string, string | undefined>> = process.env
): LicenseEncryptionConfig => {
  try {
    const previous = env.LICENSE_ENCRYPTION_PREVIOUS_KEYS
      ? z
          .record(z.string())
          .parse(parseLicenseJson(env.LICENSE_ENCRYPTION_PREVIOUS_KEYS))
      : {};
    const activeKeyId = z
      .string()
      .min(1)
      .max(100)
      .parse(env.LICENSE_ENCRYPTION_KEY_ID);
    const activeKey = z.string().min(1).parse(env.LICENSE_ENCRYPTION_KEY);
    if (Object.prototype.hasOwnProperty.call(previous, activeKeyId))
      throw new LicenseDataError();
    return { activeKeyId, keys: { ...previous, [activeKeyId]: activeKey } };
  } catch {
    throw new Error('Invalid license encryption configuration');
  }
};
