import * as Sentry from '@sentry/nextjs';
import { scrubSentryEvent, scrubTokenUrl } from '@/lib/documentation/scrub';

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_GLITCHTIP_DSN,
  environment: process.env.NEXT_PUBLIC_APP_ENV,
  tracesSampleRate: 0.01,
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
