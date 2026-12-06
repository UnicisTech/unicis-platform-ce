import { LRUCache } from 'lru-cache';
import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import type {
  LicenseManagementErrorCode,
  LicenseManagementResponse,
} from '@/types/license';
import { parseLicenseJson } from './encoding';
import type { createLicenseRuntime } from './runtime';
import { LicenseKeyStorageError } from './key-file';

type Runtime = Pick<
  ReturnType<typeof createLicenseRuntime>,
  'status' | 'activate' | 'refresh' | 'importOffline'
>;
type Action = 'activate' | 'recheck' | 'offline';
type AuditEvent = {
  action: Action;
  actorId: string | null;
  teamId: string | null;
  result: LicenseManagementErrorCode | 'UPDATED';
};

const errors: Record<LicenseManagementErrorCode, [number, string]> = {
  UNAUTHENTICATED: [401, 'An authenticated session is required.'],
  FORBIDDEN: [403, 'Only a team administrator can manage its license.'],
  INVALID_REQUEST: [400, 'Invalid license management request.'],
  INVALID_ORIGIN: [403, 'A same-origin request is required.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Use uncompressed UTF-8 JSON.'],
  PAYLOAD_TOO_LARGE: [413, 'The request body is too large.'],
  RATE_LIMITED: [429, 'Too many license requests. Try again shortly.'],
  METHOD_NOT_ALLOWED: [405, 'Method not allowed.'],
  LICENSE_INVALID: [422, 'The license could not be validated for this team.'],
  LICENSE_VERIFICATION_UNAVAILABLE: [
    503,
    'License verification is unavailable.',
  ],
  LICENSE_MANAGEMENT_UNAVAILABLE: [503, 'License management is unavailable.'],
  LICENSE_KEY_STORAGE_UNAVAILABLE: [
    503,
    'The local license key file is unavailable. Check the persistent volume or restore it from backup.',
  ],
  LICENSE_ONLINE_DISABLED: [503, 'Online license verification is disabled.'],
  LICENSE_NOT_ONLINE: [409, 'There is no online license to recheck.'],
  LICENSE_OFFLINE_UNSUPPORTED: [
    403,
    'Offline licenses are only supported on self-hosted deployments.',
  ],
  LICENSE_CLOCK_ERROR: [
    409,
    'Restore the server clock before importing a license.',
  ],
  LICENSE_BUSY: [409, 'A license check is already running.'],
  LICENSE_CONFLICT: [
    409,
    'The license changed during this request. Refresh its status.',
  ],
};

class ManagementError extends Error {
  constructor(readonly code: LicenseManagementErrorCode) {
    super(errors[code][1]);
  }
}

/** Operational lifecycle log, independent of the paid customer audit feature.
 * Deliberately construct an allowlist: no request, key, proof or error object.
 */
export const logLicenseManagement = (event: AuditEvent) => {
  console.info(
    JSON.stringify({
      event: `team.license.${event.action}`,
      at: new Date().toISOString(),
      actorId: event.actorId,
      teamId: event.teamId,
      result: event.result,
    })
  );
};

const activation = z
  .object({
    licenseKey: z
      .string()
      .min(1)
      .max(1024)
      .refine(
        (key) =>
          key === key.trim() &&
          Buffer.byteLength(key, 'utf8') <= 1024 &&
          !/[\u0000-\u001f\u007f]/.test(key)
      ),
  })
  .strict();

const sameOrigin = (req: NextApiRequest, appUrl: string | undefined) => {
  try {
    const expected = new URL(appUrl ?? '');
    const origin = req.headers.origin;
    if (
      !['http:', 'https:'].includes(expected.protocol) ||
      expected.username ||
      expected.password
    )
      throw new Error();
    // Never trust Host / X-Forwarded-Host to choose the allowed origin.
    if (
      typeof origin !== 'string' ||
      origin !== expected.origin ||
      req.headers['x-unicis-license-request'] !== '1' ||
      (req.headers['sec-fetch-site'] !== undefined &&
        req.headers['sec-fetch-site'] !== 'same-origin')
    )
      throw new ManagementError('INVALID_ORIGIN');
  } catch (error) {
    if (error instanceof ManagementError) throw error;
    throw new ManagementError('LICENSE_MANAGEMENT_UNAVAILABLE');
  }
};

/** bodyParser is disabled on these routes, so auth runs before parsing and
 * credentials never become req.body (including error-monitoring request data).
 */
const readBody = async (
  req: NextApiRequest,
  maxBytes = 4096
): Promise<unknown> => {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      req.headers['content-type'] ?? ''
    ) ||
    (req.headers['content-encoding'] &&
      req.headers['content-encoding'] !== 'identity')
  )
    throw new ManagementError('UNSUPPORTED_MEDIA_TYPE');
  const length = req.headers['content-length'];
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
    req.resume();
    throw new ManagementError('PAYLOAD_TOO_LARGE');
  }
  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = (error?: ManagementError) => {
      clearTimeout(timer);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onError);
      if (error) {
        // Drain without retaining a large body or destroying the response socket.
        req.once('error', () => {});
        req.resume();
        reject(error);
      } else resolve(Buffer.concat(chunks));
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) finish(new ManagementError('PAYLOAD_TOO_LARGE'));
      else chunks.push(chunk);
    };
    const onEnd = () => finish();
    const onError = () => finish(new ManagementError('INVALID_REQUEST'));
    const timer = setTimeout(onError, 10000);
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onError);
    req.once('aborted', onError);
  });
  try {
    return body.length
      ? parseLicenseJson(
          new TextDecoder('utf-8', { fatal: true }).decode(body),
          maxBytes
        )
      : {};
  } catch {
    throw new ManagementError('INVALID_REQUEST');
  }
};

export const createLicenseManagementHandlers = ({
  getSession,
  findMembership,
  getRuntime,
  appUrl = () => process.env.APP_URL,
  audit = logLicenseManagement,
  now = Date.now,
}: {
  getSession: (
    req: NextApiRequest,
    res: NextApiResponse
  ) => Promise<{ user?: { id?: string } } | null>;
  findMembership: (
    userId: string,
    slug: string
  ) => Promise<{ teamId: string; role: string } | null>;
  getRuntime: () => Runtime;
  appUrl?: () => string | undefined;
  audit?: (event: AuditEvent) => void;
  now?: () => number;
}) => {
  // Shared activation/recheck budget, per team and process. Ingress rate limits
  // are still required for a coordinated budget across application replicas.
  const budget = new LRUCache<string, { used: number; resetAt: number }>({
    max: 10000,
    ttl: 60000,
  });
  const handler =
    (action: Action) =>
    async (
      req: NextApiRequest,
      res: NextApiResponse<LicenseManagementResponse>
    ) => {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Vary', 'Cookie');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      let actorId: string | null = null;
      let teamId: string | null = null;
      const recheck = action === 'recheck';
      const offline = action === 'offline';
      let result: AuditEvent['result'] = 'LICENSE_MANAGEMENT_UNAVAILABLE';
      try {
        if (
          req.method !== 'POST' &&
          (action !== 'activate' || req.method !== 'GET')
        ) {
          res.setHeader('Allow', action === 'activate' ? 'GET, POST' : 'POST');
          throw new ManagementError('METHOD_NOT_ALLOWED');
        }
        // Do not invoke the bearer-auth helper, which manufactures an ADMIN role.
        if (req.headers.authorization)
          throw new ManagementError('UNAUTHENTICATED');
        const session = await getSession(req, res);
        if (!session?.user?.id) throw new ManagementError('UNAUTHENTICATED');
        actorId = session.user.id;
        const slug = req.query.slug;
        if (
          typeof slug !== 'string' ||
          !slug ||
          slug.length > 256 ||
          Object.keys(req.query).some((key) => key !== 'slug')
        )
          throw new ManagementError('INVALID_REQUEST');
        const membership = await findMembership(actorId, slug);
        if (!membership) throw new ManagementError('FORBIDDEN');
        teamId = membership.teamId;
        if (membership.role !== 'ADMIN') throw new ManagementError('FORBIDDEN');
        if (req.method === 'POST') {
          sameOrigin(req, appUrl());
          const time = now();
          const previous = budget.get(teamId);
          const counter =
            previous && time < previous.resetAt
              ? previous
              : { used: 0, resetAt: time + 60000 };
          res.setHeader('X-RateLimit-Limit', '5');
          res.setHeader(
            'X-RateLimit-Remaining',
            String(Math.max(0, 4 - counter.used))
          );
          if (counter.used >= 5) {
            res.setHeader(
              'Retry-After',
              String(Math.max(1, Math.ceil((counter.resetAt - time) / 1000)))
            );
            throw new ManagementError('RATE_LIMITED');
          }
          counter.used++;
          budget.set(teamId, counter);
          const body = await readBody(req, offline ? 32768 : 4096);
          const parsed = (
            offline
              ? z
                  .object({
                    schemaVersion: z.literal(1),
                    token: z.string().min(1).max(32768),
                  })
                  .strict()
              : recheck
                ? z.object({}).strict()
                : activation
          ).safeParse(body);
          if (!parsed.success) throw new ManagementError('INVALID_REQUEST');
          const runtime = getRuntime();
          const outcome = offline
            ? await runtime.importOffline(
                teamId,
                (parsed.data as { token: string }).token
              )
            : recheck
              ? await runtime.refresh(teamId, true)
              : await runtime.activate(
                  teamId,
                  (parsed.data as { licenseKey: string }).licenseKey
                );
          switch (outcome.kind) {
            case 'updated':
              break;
            case 'denied':
            case 'invalid':
              throw new ManagementError('LICENSE_INVALID');
            case 'unavailable':
              throw new ManagementError('LICENSE_VERIFICATION_UNAVAILABLE');
            case 'disabled':
              throw new ManagementError('LICENSE_ONLINE_DISABLED');
            case 'unsupported':
              throw new ManagementError('LICENSE_OFFLINE_UNSUPPORTED');
            case 'clock-error':
              throw new ManagementError('LICENSE_CLOCK_ERROR');
            case 'skipped':
              throw new ManagementError('LICENSE_NOT_ONLINE');
            case 'busy':
              throw new ManagementError('LICENSE_BUSY');
            case 'superseded':
              throw new ManagementError('LICENSE_CONFLICT');
          }
        }
        const data = await getRuntime().status(teamId);
        result = 'UPDATED';
        res.status(200).json({ data, error: null });
      } catch (error) {
        result =
          error instanceof ManagementError
            ? error.code
            : error instanceof LicenseKeyStorageError
              ? 'LICENSE_KEY_STORAGE_UNAVAILABLE'
              : 'LICENSE_MANAGEMENT_UNAVAILABLE';
        const [status, message] = errors[result];
        res
          .status(status)
          .json({ data: null, error: { code: result, message } });
      } finally {
        if (req.method === 'POST') {
          try {
            audit({ action, actorId, teamId, result });
          } catch {
            /* Logging failure must not change the committed result. */
          }
        }
      }
    };
  return {
    license: handler('activate'),
    recheck: handler('recheck'),
    offline: handler('offline'),
  };
};
