/** @jest-environment node */
import { describeError, logError, logInfo, logWarn } from '@/lib/logger';

const capture = (method: 'log' | 'warn' | 'error') =>
  jest.spyOn(console, method).mockImplementation(() => undefined);

afterEach(() => jest.restoreAllMocks());

describe('logger', () => {
  it('reduces errors to name, message, status and code', () => {
    const error = Object.assign(new Error('boom'), {
      status: 502,
      code: 'E_UPSTREAM',
      stack: 'secret stack',
      config: { headers: { Authorization: 'Bearer abc' } },
    });
    expect(describeError(error)).toEqual({
      name: 'Error',
      message: 'boom',
      status: 502,
      code: 'E_UPSTREAM',
    });
  });

  it('redacts sensitive keys at any depth', () => {
    const spy = capture('log');
    logInfo('payload', {
      teamId: 't1',
      password: 'hunter2',
      user: { email: 'a@b.c', name: 'Ada' },
      headers: { Authorization: 'Bearer abc' },
      fleetToken: 'xyz',
    });
    expect(spy).toHaveBeenCalledWith('payload', {
      teamId: 't1',
      password: '[REDACTED]',
      user: { email: '[REDACTED]', name: 'Ada' },
      headers: '[REDACTED]',
      fleetToken: '[REDACTED]',
    });
  });

  it('logs only the status of a Response', () => {
    const spy = capture('warn');
    logWarn('upstream', new Response('secret body', { status: 500 }));
    expect(spy).toHaveBeenCalledWith('upstream', { status: 500, ok: false });
  });

  it('clips long strings and never writes stacks', () => {
    const spy = capture('error');
    logError('failed', new Error('x'.repeat(1000)));
    const detail = spy.mock.calls[0][1] as { message: string };
    expect(detail.message.length).toBeLessThanOrEqual(301);
    expect(JSON.stringify(spy.mock.calls[0])).not.toContain('at ');
  });
});
