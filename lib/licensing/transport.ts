import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { checkServerIdentity } from 'node:tls';
import { TextDecoder } from 'node:util';
import { z } from 'zod';
import { parseLicenseJson } from './encoding';

export class LicenseTransportError extends Error {
  constructor(readonly retryable: boolean) {
    super('License verification unavailable');
    this.name = 'LicenseTransportError';
  }
}
export const licenseApiOrigin = (value: string): string => {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new Error('Invalid license API configuration');
  }
};

const responseSchema = z
  .object({ token: z.string().min(1).max(32768) })
  .strict();
export type LicensePost = (body: string) => Promise<string>;

/** Dedicated HTTPS requests never inherit Fleet's global Agent/TLS override.
 * requestImpl exists for local transport tests; it is not runtime configuration.
 */
export const createLicensePost = (
  baseUrl: string,
  timeoutMs: number,
  requestImpl: (
    options: RequestOptions,
    callback: (res: IncomingMessage) => void
  ) => ReturnType<typeof httpsRequest> = httpsRequest
): LicensePost => {
  const url = new URL('/v1/unicis/licenses/verify', licenseApiOrigin(baseUrl));
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000)
    throw new Error('Invalid license API configuration');
  return (body) =>
    new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: LicenseTransportError, value?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value!);
      };
      const timer = setTimeout(() => {
        finish(new LicenseTransportError(true));
        req.destroy();
      }, timeoutMs);
      let req: ReturnType<typeof httpsRequest>;
      try {
        if (Buffer.byteLength(body) > 32768)
          throw new LicenseTransportError(false);
        req = requestImpl(
          {
            protocol: 'https:',
            hostname: url.hostname,
            port: url.port || 443,
            path: url.pathname,
            method: 'POST',
            agent: false,
            rejectUnauthorized: true,
            checkServerIdentity,
            minVersion: 'TLSv1.2',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'Content-Length': Buffer.byteLength(body),
              'Accept-Encoding': 'identity',
            },
          },
          (res) => {
            const status = res.statusCode ?? 0;
            if (status !== 200) {
              finish(
                new LicenseTransportError(status === 429 || status >= 500)
              );
              res.destroy();
              return;
            }
            if (
              !/^application\/json(?:\s*;|$)/i.test(
                res.headers['content-type'] ?? ''
              ) ||
              (res.headers['content-encoding'] &&
                res.headers['content-encoding'] !== 'identity') ||
              Number(res.headers['content-length'] ?? 0) > 32768
            ) {
              finish(new LicenseTransportError(false));
              res.destroy();
              return;
            }
            let length = 0;
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => {
              length += chunk.length;
              if (length > 32768) {
                finish(new LicenseTransportError(false));
                res.destroy();
              } else chunks.push(chunk);
            });
            res.on('error', () => finish(new LicenseTransportError(true)));
            res.on('aborted', () => finish(new LicenseTransportError(true)));
            res.on('end', () => {
              try {
                const json = new TextDecoder('utf-8', { fatal: true }).decode(
                  Buffer.concat(chunks)
                );
                finish(
                  undefined,
                  responseSchema.parse(parseLicenseJson(json)).token
                );
              } catch {
                finish(new LicenseTransportError(false));
              }
            });
          }
        );
        req.on('error', () => finish(new LicenseTransportError(true)));
        req.end(body);
      } catch {
        finish(new LicenseTransportError(false));
      }
    });
};
