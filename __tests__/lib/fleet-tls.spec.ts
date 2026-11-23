/** @jest-environment node */
jest.mock('../../lib/env', () => ({ __esModule: true, default: {} }));
jest.mock('../../lib/fleet/mock/config', () => ({
  isFleetMockEnabled: () => false,
}));
jest.mock('../../lib/fleet/cookies', () => ({
  notifyFleetAuthExpired: jest.fn(),
}));

const load = () => {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../../lib/fleet/apiBase');
  });
  return process.env.NODE_TLS_REJECT_UNAUTHORIZED;
};

describe('Fleet TLS verification', () => {
  const original = {
    flag: process.env.FLEET_TLS_INSECURE,
    tls: process.env.NODE_TLS_REJECT_UNAUTHORIZED,
  };
  afterEach(() => {
    for (const [key, value] of [
      ['FLEET_TLS_INSECURE', original.flag],
      ['NODE_TLS_REJECT_UNAUTHORIZED', original.tls],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('leaves certificate verification on by default', () => {
    delete process.env.FLEET_TLS_INSECURE;
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    expect(load()).toBeUndefined();
  });

  it('ignores the obsolete Fleet override', () => {
    process.env.FLEET_TLS_INSECURE = 'true';
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    expect(load()).toBeUndefined();
  });
});
