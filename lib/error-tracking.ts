import * as Sentry from '@sentry/nextjs';

export type TrackedModule = 'policy-hub' | 'compliance-portal' | 'incident';

/**
 * Report an unexpected error to GlitchTip, tagged with the module so the
 * project can be filtered by it. Never include user content in `extra`:
 * ids and enums only. URLs are scrubbed in sentry.server.config.ts.
 */
export const captureModuleError = (
  module: TrackedModule,
  error: unknown,
  extra?: Record<string, string | number | boolean | null | undefined>
) => {
  try {
    Sentry.captureException(error, { tags: { module }, extra });
  } catch {
    // error tracking must never turn into a second error
  }
  try {
    Sentry.logger.error('Unexpected error', {
      module,
      error: error instanceof Error ? error.name : 'Unknown',
      ...extra,
    });
  } catch {
    // error tracking must never turn into a second error
  }
};

/** Wrap an async function so unexpected errors are reported, then rethrown. */
export const withErrorTracking =
  <A extends unknown[], R>(
    module: TrackedModule,
    fn: (...args: A) => Promise<R>
  ) =>
  async (...args: A): Promise<R> => {
    try {
      return await fn(...args);
    } catch (error) {
      captureModuleError(module, error);
      throw error;
    }
  };

/**
 * Structured log for a milestone, searchable in GlitchTip under Logs. Use ids
 * and enums as attributes, never titles, names, emails or other user text.
 */
export const logModuleEvent = (
  module: TrackedModule,
  message: string,
  attributes?: Record<string, string | number | boolean | null | undefined>,
  level: 'info' | 'warn' = 'info'
) => {
  try {
    Sentry.logger[level](message, { module, ...attributes });
  } catch {
    // logging must never turn into an error
  }
};
