/**
 * Token pages carry bearer tokens in the path. Remove them before a URL
 * reaches error tracking (GlitchTip) or any other third party (spec 7.5).
 */
const TOKEN_PATHS: [RegExp, string][] = [
  // Public Compliance Portal links are unguessable; keep them out of reports
  [/\/compliance\/[a-z2-7]{12}(?![a-z0-9])/g, '/compliance/[slug]'],
  [/\/api\/compliance\/[a-z2-7]{12}(?![a-z0-9])/g, '/api/compliance/[slug]'],
  [/\/d\/confirm\/[A-Za-z0-9_-]+/g, '/d/confirm/[token]'],
  [/\/d\/(?!confirm\/)[A-Za-z0-9_-]+/g, '/d/[token]'],
  [
    /\/api\/public\/documentation\/file\/[A-Za-z0-9_-]+/g,
    '/api/public/documentation/file/[token]',
  ],
];

export const scrubTokenUrl = <T extends string | undefined | null>(url: T): T =>
  (url
    ? TOKEN_PATHS.reduce((u, [re, to]) => u.replace(re, to), url as string)
    : url) as T;

export const isTokenPath = (pathname: string) =>
  pathname.startsWith('/d/') ||
  pathname.startsWith('/api/public/documentation/');

/** Sentry `beforeSend`/`beforeBreadcrumb` helper. */
export const scrubSentryEvent = <
  E extends {
    request?: { url?: string };
    transaction?: string;
    breadcrumbs?: unknown;
  },
>(
  event: E
): E => {
  if (event.request?.url) event.request.url = scrubTokenUrl(event.request.url);
  if (event.transaction) event.transaction = scrubTokenUrl(event.transaction);
  const crumbs = event.breadcrumbs as
    | { data?: { url?: string; from?: string; to?: string } }[]
    | undefined;
  crumbs?.forEach((c) => {
    if (c.data?.url) c.data.url = scrubTokenUrl(c.data.url);
    if (c.data?.from) c.data.from = scrubTokenUrl(c.data.from);
    if (c.data?.to) c.data.to = scrubTokenUrl(c.data.to);
  });
  return event;
};

/** Sentry `beforeSendLog` helper: logs must not carry token or portal URLs. */
export const scrubSentryLog = <
  L extends { message?: unknown; attributes?: Record<string, unknown> },
>(
  log: L
): L => {
  if (typeof log.message === 'string') log.message = scrubTokenUrl(log.message);
  if (log.attributes) {
    for (const [key, value] of Object.entries(log.attributes)) {
      if (typeof value === 'string') {
        log.attributes[key] = scrubTokenUrl(value);
      }
    }
  }
  return log;
};
