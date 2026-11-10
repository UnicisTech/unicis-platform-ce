import { z } from 'zod';
import { parseLicenseJson } from './encoding';
import type { VerificationConfig } from './verification';

export const readLicenseVerificationConfig = (
  env: Readonly<Record<string, string | undefined>> = process.env
): VerificationConfig => {
  try {
    const seconds = (value: string | undefined, fallback: number) =>
      value === undefined || value === ''
        ? fallback
        : z.coerce.number().int().min(0).max(300).parse(value);
    return {
      issuer: z.string().min(1).parse(env.LICENSEGATE_ISSUER),
      accountId: z
        .string()
        .regex(/^[0-9]+$/)
        .parse(env.LICENSEGATE_USER_ID),
      publicKeys: z
        .record(z.string())
        .parse(parseLicenseJson(env.LICENSEGATE_PUBLIC_KEYS ?? '')),
      clockToleranceSeconds: seconds(env.LICENSE_CLOCK_TOLERANCE_SECONDS, 60),
      maxResponseAgeSeconds: seconds(env.LICENSE_MAX_RESPONSE_AGE_SECONDS, 60),
    };
  } catch {
    throw new Error('Invalid license verification configuration');
  }
};
