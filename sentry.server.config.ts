import * as Sentry from '@sentry/nextjs';
import { glitchTipLogsEnabled } from '@/lib/glitchtip-logs';
import {
  scrubSentryEvent,
  scrubSentryLog,
  scrubTokenUrl,
} from '@/lib/documentation/scrub';

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_GLITCHTIP_DSN,
  environment: process.env.NEXT_PUBLIC_APP_ENV,
  tracesSampleRate: 0.01,
  // Structured logs, shown under Logs in GlitchTip (GLITCHTIP_ENABLE_LOGS)
  enableLogs: glitchTipLogsEnabled(),
  beforeSendLog: (log) => scrubSentryLog(log),
  // Server console.warn and console.error also become logs, so failures that
  // only reach the console are still searchable
  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
  ],
  // Token pages (/d/*) carry bearer tokens in the path: never send them on
  beforeSend: (event) => scrubSentryEvent(event),
  beforeSendTransaction: (event) => scrubSentryEvent(event),
  beforeBreadcrumb: (breadcrumb) => {
    if (breadcrumb.data) {
      for (const key of ['url', 'from', 'to'] as const) {
        if (typeof breadcrumb.data[key] === 'string') {
          breadcrumb.data[key] = scrubTokenUrl(breadcrumb.data[key]);
        }
      }
    }
    return breadcrumb;
  },
});
