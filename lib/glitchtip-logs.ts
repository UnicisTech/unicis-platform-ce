/**
 * GLITCHTIP_ENABLE_LOGS switches structured logs on or off. Logs are on unless
 * the value is false, 0, off or no (any case). Server and edge read it at
 * runtime; the browser bundle gets it at build time through next.config.js
 * (NEXT_PUBLIC_GLITCHTIP_ENABLE_LOGS), so set it before building.
 */
export const parseLogsFlag = (value: string | undefined | null) =>
  !['false', '0', 'off', 'no'].includes((value ?? '').trim().toLowerCase());

export const glitchTipLogsEnabled = () =>
  parseLogsFlag(
    process.env.GLITCHTIP_ENABLE_LOGS ??
      process.env.NEXT_PUBLIC_GLITCHTIP_ENABLE_LOGS
  );
