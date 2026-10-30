/** @jest-environment node */
import { glitchTipLogsEnabled, parseLogsFlag } from '@/lib/glitchtip-logs';

describe('GLITCHTIP_ENABLE_LOGS', () => {
  it('is on by default and off only for explicit false values', () => {
    for (const on of [undefined, '', 'true', '1', 'on', 'yes', 'TRUE']) {
      expect(parseLogsFlag(on)).toBe(true);
    }
    for (const off of ['false', 'FALSE', ' false ', '0', 'off', 'no']) {
      expect(parseLogsFlag(off)).toBe(false);
    }
  });

  it('reads the runtime variable, falling back to the build-time one', () => {
    const saved = { ...process.env };
    process.env.GLITCHTIP_ENABLE_LOGS = 'false';
    expect(glitchTipLogsEnabled()).toBe(false);
    delete process.env.GLITCHTIP_ENABLE_LOGS;
    process.env.NEXT_PUBLIC_GLITCHTIP_ENABLE_LOGS = 'false';
    expect(glitchTipLogsEnabled()).toBe(false);
    process.env = saved;
  });
});
