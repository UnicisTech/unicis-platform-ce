/* eslint @typescript-eslint/no-var-requires: "off" */
const { i18n } = require('./next-i18next.config');
const removeImports = require('next-remove-imports')({
  test: /node_modules\/@uiw([\s\S]*?)\.(tsx|ts|js|mjs|jsx)$/, // Target only @uiw files
});

// Redirect root URL to login page
const redirects = [
  {
    source: '/',
    destination: '/auth/login',
    permanent: true,
  },
];

// matomo.js is loaded from the Matomo instance, so its origin must be allowed
// in script-src or the CSP silently blocks all tracking.
const matomoOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_MATOMO_URL
      ? new URL(process.env.NEXT_PUBLIC_MATOMO_URL).origin
      : '';
  } catch {
    return '';
  }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // One variable (GLITCHTIP_ENABLE_LOGS) drives logs on server, edge and browser
  env: {
    NEXT_PUBLIC_GLITCHTIP_ENABLE_LOGS: process.env.GLITCHTIP_ENABLE_LOGS ?? '',
  },
  ...(process.env.INCIDENT_E2E === 'true'
    ? {
        distDir: '.next-incident-e2e',
        typescript: { tsconfigPath: 'tsconfig.incident-e2e.json' },
      }
    : {}),
  outputFileTracingIncludes: {
    '/api/**': ['./node_modules/openid-client/**', './node_modules/jose/**'],
  },
  images: {
    unoptimized: true,
  },
  i18n, // Localization settings
  webpack: (config, { isServer }) => {
    // ← ADD HERE
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        stream: false,
        crypto: false,
      };
    }
    return config;
  },
  async redirects() {
    return redirects;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              // Next.js hydration and reCAPTCHA require inline scripts;
              // dev mode also requires unsafe-eval for HMR
              `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''} https://www.google.com https://www.gstatic.com${matomoOrigin ? ` ${matomoOrigin}` : ''}`,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https: blob:",
              // Matomo (self-hosted), GlitchTip (EU-hosted), AI endpoint (OVH EU), push endpoints
              "connect-src 'self' https:",
              // IAP course iframes are sandboxed; allow https sources
              "frame-src 'self' https:",
              "frame-ancestors 'none'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
      {
        // Token pages: no referrer, no caching, no indexing (spec 7.5)
        source: '/d/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        // Compliance Portal: always noindex, no referrer, re-validated per request
        // (the kill switch and slug regeneration must take effect immediately)
        source: '/compliance/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/api/compliance/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      {
        source: '/api/public/documentation/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
  rewrites: async () => {
    return [
      {
        source: '/.well-known/saml.cer',
        destination: '/api/well-known/saml.cer',
      },
      {
        source: '/.well-known/saml-configuration',
        destination: '/well-known/saml-configuration',
      },
    ];
  },
};

module.exports = removeImports(nextConfig);
