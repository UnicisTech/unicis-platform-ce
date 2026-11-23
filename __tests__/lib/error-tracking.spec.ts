/** @jest-environment node */
jest.mock('lib/email/sendEmail', () => ({ sendEmail: jest.fn() }));
import * as Sentry from '@sentry/nextjs';
import { captureModuleError, withErrorTracking } from '@/lib/error-tracking';
import { sendDocError } from '@/lib/documentation/api';
import { scrubTokenUrl } from '@/lib/documentation/scrub';
import { createMockRes } from '../helpers/mockReqRes';

jest.mock('@sentry/nextjs', () => ({
  captureException: jest.fn(),
  logger: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
}));

describe('GlitchTip error tracking for Policy Hub and Compliance Portal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('tags captured errors with the module', () => {
    const err = new Error('boom');
    captureModuleError('compliance-portal', err);
    expect(Sentry.captureException).toHaveBeenCalledWith(
      err,
      expect.objectContaining({ tags: { module: 'compliance-portal' } })
    );
  });

  it('also writes a structured log without user content', () => {
    captureModuleError('policy-hub', new TypeError('secret title'));
    expect(Sentry.logger.error).toHaveBeenCalledWith(
      'Unexpected error',
      expect.objectContaining({ module: 'policy-hub', error: 'TypeError' })
    );
    expect(
      JSON.stringify((Sentry.logger.error as jest.Mock).mock.calls)
    ).not.toContain('secret title');
  });

  it('reports then rethrows from a wrapped function', async () => {
    const err = new Error('db down');
    const fn = withErrorTracking('compliance-portal', async () => {
      throw err;
    });
    await expect(fn()).rejects.toBe(err);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('reports unexpected API errors but not expected ones', () => {
    const res = createMockRes();
    sendDocError(res, new Error('unexpected'));
    expect(res._getStatusCode()).toBe(500);
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ tags: { module: 'policy-hub' } })
    );

    jest.clearAllMocks();
    const res2 = createMockRes();
    sendDocError(res2, new Error('Unauthorized'));
    expect(res2._getStatusCode()).toBe(401);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('keeps the portal link out of reports', () => {
    expect(scrubTokenUrl('https://x.io/compliance/qxg2gtphdz4y?lang=en')).toBe(
      'https://x.io/compliance/[slug]?lang=en'
    );
    expect(scrubTokenUrl('/api/compliance/qxg2gtphdz4y')).toBe(
      '/api/compliance/[slug]'
    );
    expect(scrubTokenUrl('/compliance/qxg2gtphdz4y/policies/abc')).toBe(
      '/compliance/[slug]/policies/abc'
    );
  });
});

describe('structured logs', () => {
  it('scrubs token and portal URLs from log messages and attributes', async () => {
    const { scrubSentryLog } = await import('@/lib/documentation/scrub');
    const log = scrubSentryLog({
      message: 'GET /compliance/qxg2gtphdz4y failed',
      attributes: { url: '/d/abcDEF123_-token', n: 3 },
    });
    expect(log.message).toBe('GET /compliance/[slug] failed');
    expect(log.attributes).toEqual({ url: '/d/[token]', n: 3 });
  });
});
