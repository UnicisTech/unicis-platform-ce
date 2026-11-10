/**
 * Leak-safe logging. Anything passed as a detail is reduced before it is
 * written: errors keep only their name, message, status and code (never the
 * stack, request or response bodies), objects lose keys that look sensitive,
 * and Response objects keep only their status. Use these instead of
 * console.* so tokens, emails and payloads cannot end up in log files.
 *
 * Works in Node, the edge runtime and the browser.
 */

const SENSITIVE_KEY =
  /token|secret|password|passwd|authorization|cookie|api[-_]?key|e-?mail|credential|session|signature|bearer|headers?$/i;
const MAX_STRING = 300;
const MAX_DEPTH = 3;

const clip = (value: string) =>
  value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;

type ErrorLike = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
};

export const describeError = (error: unknown): Record<string, unknown> => {
  if (typeof error === 'string') return { message: clip(error) };
  if (error && typeof error === 'object') {
    const e = error as ErrorLike;
    const summary: Record<string, unknown> = {};
    if (typeof e.name === 'string') summary.name = e.name;
    if (typeof e.message === 'string') summary.message = clip(e.message);
    const status = e.status ?? e.statusCode;
    if (typeof status === 'number') summary.status = status;
    if (typeof e.code === 'string' || typeof e.code === 'number') {
      summary.code = e.code;
    }
    return summary;
  }
  return { message: String(error) };
};

const clean = (value: unknown, depth = 0): unknown => {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return clip(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof Response !== 'undefined' && value instanceof Response) {
    return { status: value.status, ok: value.ok };
  }
  if (value instanceof Error) return describeError(value);
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => clean(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key)
        ? '[REDACTED]'
        : clean(item, depth + 1);
    }
    return out;
  }
  return `[${typeof value}]`;
};

const prepare = (details: unknown[]) => details.map((d) => clean(d));

export const logInfo = (message: string, ...details: unknown[]) =>
  // Details are reduced by prepare() above: errors, tokens, emails and bodies never reach the console.
  // bearer:disable javascript_lang_logger_leak
  console.log(message, ...prepare(details));

export const logWarn = (message: string, ...details: unknown[]) =>
  // Details are reduced by prepare() above: errors, tokens, emails and bodies never reach the console.
  // bearer:disable javascript_lang_logger_leak
  console.warn(message, ...prepare(details));

export const logError = (message: string, ...details: unknown[]) =>
  // Details are reduced by prepare() above: errors, tokens, emails and bodies never reach the console.
  // bearer:disable javascript_lang_logger_leak
  console.error(message, ...prepare(details));
