import { randomBytes } from 'node:crypto';
import type { HostingType } from './policy';
import type { LicenseVerifier, VerifiedOnlineResult } from './verification';
import { LicenseTransportError, type LicensePost } from './transport';

export type OnlineCheckInput = {
  teamId: string;
  hostingType: HostingType;
  licenseKey: string;
  minimumRevision?: { licenseId: string; revision: number };
};
export type OnlineCheckResult = VerifiedOnlineResult | { kind: 'unavailable' };
export type RefreshOutcome =
  | {
      kind:
        | 'updated'
        | 'unavailable'
        | 'superseded'
        | 'busy'
        | 'skipped'
        | 'disabled';
    }
  | Extract<VerifiedOnlineResult, { kind: 'denied' }>;
export type OnlineCheck = (
  input: OnlineCheckInput
) => Promise<OnlineCheckResult>;

export const createOnlineLicenseClient = ({
  accountId,
  verifier,
  post,
  maxAttempts = 2,
  now = Date.now,
  wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
}: {
  accountId: string;
  verifier: LicenseVerifier;
  post: LicensePost;
  maxAttempts?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}): OnlineCheck => {
  if (
    !/^[0-9]{1,64}$/.test(accountId) ||
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 3
  )
    throw new Error('Invalid license API configuration');
  return async (input) => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const nonce = randomBytes(32).toString('base64url');
      const startedAtMs = now();
      try {
        const token = await post(
          JSON.stringify({
            schemaVersion: 1,
            accountId,
            licenseKey: input.licenseKey,
            teamId: input.teamId,
            hostingType: input.hostingType,
            nonce,
          })
        );
        return verifier.verifyOnline(token, {
          ...input,
          nonce,
          startedAtMs,
          nowMs: now(),
        });
      } catch (error) {
        if (
          !(error instanceof LicenseTransportError) ||
          !error.retryable ||
          attempt + 1 === maxAttempts
        )
          return { kind: 'unavailable' };
        await wait(100 * 2 ** attempt);
      }
    }
    return { kind: 'unavailable' };
  };
};
