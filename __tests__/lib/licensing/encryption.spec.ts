/** @jest-environment node */
import { randomBytes } from 'node:crypto';
import {
  createLicenseCipher,
  readLicenseEncryptionConfig,
} from '@/lib/licensing/encryption';
import { LicenseDataError } from '@/lib/licensing/encoding';

describe('license encryption at rest', () => {
  const first = randomBytes(32).toString('base64');
  const second = randomBytes(32).toString('base64');
  const cipher = createLicenseCipher({ activeKeyId: 'first', keys: { first } });
  const secret = 'test-key-never-from-a-customer';

  it('authenticates ciphertext, randomizes repeated encryptions, and binds the team and purpose', () => {
    const encrypted = cipher.encrypt(secret, 'team-1', 'license-key');
    expect(encrypted).not.toContain(secret);
    expect(cipher.decrypt(encrypted, 'team-1', 'license-key')).toBe(secret);
    expect(cipher.encrypt(secret, 'team-1', 'license-key')).not.toBe(encrypted);
    expect(() => cipher.decrypt(encrypted, 'team-2', 'license-key')).toThrow(
      LicenseDataError
    );
    expect(() => cipher.decrypt(encrypted, 'team-1', 'license-proof')).toThrow(
      LicenseDataError
    );
    const wrongKey = createLicenseCipher({
      activeKeyId: 'first',
      keys: { first: second },
    });
    expect(() => wrongKey.decrypt(encrypted, 'team-1', 'license-key')).toThrow(
      LicenseDataError
    );
  });

  it.each(['iv', 'ciphertext', 'tag', 'kid', 'version', 'alg'])(
    'rejects tampering with %s',
    (field) => {
      const envelope = JSON.parse(
        cipher.encrypt(secret, 'team-1', 'license-key')
      );
      envelope[field] = field === 'version' ? 2 : 'tampered';
      expect(() =>
        cipher.decrypt(JSON.stringify(envelope), 'team-1', 'license-key')
      ).toThrow(/^Invalid license data$/);
    }
  );

  it('supports explicit key rotation and decrypting old records until their key is removed', () => {
    const previous = cipher.encrypt(secret, 'team-1', 'license-key');
    const config = { activeKeyId: 'second', keys: { first, second } };
    const rotated = createLicenseCipher(config);
    config.activeKeyId = 'changed-after-construction';
    expect(rotated.decrypt(previous, 'team-1', 'license-key')).toBe(secret);
    const current = rotated.encrypt(secret, 'team-1', 'license-key');
    expect(JSON.parse(current).kid).toBe('second');
    const onlyNew = createLicenseCipher({
      activeKeyId: 'second',
      keys: { second },
    });
    expect(onlyNew.decrypt(current, 'team-1', 'license-key')).toBe(secret);
    expect(() => onlyNew.decrypt(previous, 'team-1', 'license-key')).toThrow(
      LicenseDataError
    );
    expect(() => cipher.decrypt(current, 'team-1', 'license-key')).toThrow(
      LicenseDataError
    );
  });

  it('enforces key/proof size and strict envelopes while supporting full-size encrypted proofs', () => {
    const proof = 'x'.repeat(32768);
    expect(
      cipher.decrypt(
        cipher.encrypt(proof, 'team-1', 'license-proof'),
        'team-1',
        'license-proof'
      )
    ).toBe(proof);
    expect(() =>
      cipher.encrypt('x'.repeat(1025), 'team-1', 'license-key')
    ).toThrow(LicenseDataError);
    expect(() =>
      cipher.encrypt(proof + 'x', 'team-1', 'license-proof')
    ).toThrow(LicenseDataError);
    expect(() => cipher.encrypt('', 'team-1', 'license-key')).toThrow(
      LicenseDataError
    );
    expect(() => cipher.encrypt(secret, '', 'license-key')).toThrow(
      LicenseDataError
    );
    expect(() => cipher.decrypt('{}', 'team-1', 'license-key')).toThrow(
      LicenseDataError
    );
    const envelope = cipher.encrypt(secret, 'team-1', 'license-key');
    expect(() =>
      cipher.decrypt(
        envelope.replace('"version":1', '"version":1,"version":1'),
        'team-1',
        'license-key'
      )
    ).toThrow(LicenseDataError);
  });

  it('requires versioned 32-byte encryption keys and never includes invalid secrets in errors', () => {
    const invalidKeys: Record<string, string>[] = [
      { first: 'secret-which-must-not-leak' },
      { first: randomBytes(31).toString('base64') },
      {},
    ];
    for (const keys of invalidKeys) {
      expect(() => createLicenseCipher({ activeKeyId: 'first', keys })).toThrow(
        /^Invalid license encryption configuration$/
      );
    }
    expect(() => readLicenseEncryptionConfig({})).toThrow(
      /^Invalid license encryption configuration$/
    );
    const env = {
      LICENSE_ENCRYPTION_KEY_ID: 'second',
      LICENSE_ENCRYPTION_KEY: second,
      LICENSE_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ first }),
    };
    expect(readLicenseEncryptionConfig(env)).toEqual({
      activeKeyId: 'second',
      keys: { first, second },
    });
    expect(() =>
      readLicenseEncryptionConfig({
        ...env,
        LICENSE_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ second }),
      })
    ).toThrow(/^Invalid license encryption configuration$/);
  });
});
