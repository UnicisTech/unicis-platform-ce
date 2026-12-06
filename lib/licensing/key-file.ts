import { randomBytes, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fsyncSync,
  fstatSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';
import { parseLicenseJson } from './encoding';
import {
  createLicenseCipher,
  readLicenseEncryptionConfig,
  type LicenseCipher,
} from './encryption';

const keyFileSchema = z
  .object({
    activeKeyId: z.string(),
    keys: z.record(z.string()),
  })
  .strict();
const maxKeyFileBytes = 8192;

const hasCode = (error: unknown, code: string) =>
  error instanceof Error && 'code' in error && error.code === code;

export class LicenseKeyStorageError extends Error {
  constructor() {
    super('License encryption key storage is unavailable');
  }
}

export const createLicenseKeyFile = (path: string) => {
  let loaded: LicenseCipher | undefined;
  const read = () => {
    if (loaded) return loaded;
    try {
      const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = fstatSync(file);
        if (!stat.isFile() || stat.mode & 0o077 || stat.size > maxKeyFileBytes)
          throw new LicenseKeyStorageError();
        const config = keyFileSchema.parse(
          parseLicenseJson(readFileSync(file, 'utf8'), maxKeyFileBytes)
        );
        loaded = createLicenseCipher(config);
        return loaded;
      } finally {
        closeSync(file);
      }
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw new LicenseKeyStorageError();
    }
  };
  const requireCipher = () => {
    const cipher = read();
    if (!cipher) throw new LicenseKeyStorageError();
    return cipher;
  };

  return {
    exists: () => Boolean(read()),
    create() {
      const activeKeyId = randomUUID();
      const config = {
        activeKeyId,
        keys: { [activeKeyId]: randomBytes(32).toString('base64') },
      };
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        const tempPath = `${path}.${randomUUID()}.tmp`;
        const file = openSync(tempPath, 'wx', 0o600);
        try {
          try {
            writeFileSync(file, JSON.stringify(config), 'utf8');
            fsyncSync(file);
          } finally {
            closeSync(file);
          }
          // Publish a complete file and keep the first process's key on races.
          try {
            linkSync(tempPath, path);
          } catch (error) {
            if (!hasCode(error, 'EEXIST')) throw error;
          }
        } finally {
          unlinkSync(tempPath);
        }
        requireCipher();
      } catch {
        throw new LicenseKeyStorageError();
      }
    },
    cipher: {
      encrypt: (...args: Parameters<LicenseCipher['encrypt']>) =>
        requireCipher().encrypt(...args),
      decrypt: (...args: Parameters<LicenseCipher['decrypt']>) =>
        requireCipher().decrypt(...args),
    },
  };
};

export const getLicenseEncryption = () => {
  const {
    LICENSE_ENCRYPTION_KEY,
    LICENSE_ENCRYPTION_KEY_ID,
    LICENSE_ENCRYPTION_PREVIOUS_KEYS,
    LICENSE_ENCRYPTION_KEY_FILE,
  } = process.env;
  if (
    LICENSE_ENCRYPTION_KEY ||
    LICENSE_ENCRYPTION_KEY_ID ||
    LICENSE_ENCRYPTION_PREVIOUS_KEYS
  ) {
    return { cipher: createLicenseCipher(readLicenseEncryptionConfig()) };
  }
  const keyFile = createLicenseKeyFile(
    resolve(LICENSE_ENCRYPTION_KEY_FILE || '.unicis-state/license-keys.json')
  );
  return { cipher: keyFile.cipher, keyFile };
};
