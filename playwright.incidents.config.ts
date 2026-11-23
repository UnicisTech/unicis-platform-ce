import { defineConfig } from '@playwright/test';
import { randomBytes } from 'crypto';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { assertTestDatabase } from './tests/e2e/incidents/fixtures';

// Opt-in suite: never fall back to the developer's DATABASE_URL.
const databaseURL = process.env.INCIDENT_E2E_DATABASE_URL;
assertTestDatabase(databaseURL);
const baseURL = process.env.INCIDENT_E2E_BASE_URL ?? 'http://127.0.0.1:4109';
if (!['127.0.0.1', 'localhost'].includes(new URL(baseURL).hostname))
  throw new Error('Incident E2E requires a local application server');
const stateDir =
  process.env.INCIDENT_E2E_STATE_DIR ??
  mkdtempSync(path.join(tmpdir(), 'unicis-incident-e2e-'));
process.env.INCIDENT_E2E_STATE_DIR = stateDir;
process.env.INCIDENT_E2E_BASE_URL = baseURL;
process.env.INCIDENT_E2E_SECRET =
  process.env.INCIDENT_E2E_SECRET ?? randomBytes(32).toString('hex');

export default defineConfig({
  testDir: './tests/e2e/incidents',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: path.join(stateDir, 'results'),
  use: {
    baseURL,
    browserName: 'chromium',
    channel: 'chrome',
    headless: true,
    storageState: path.join(stateDir, 'member.json'),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `"${process.execPath}" --import tsx tests/e2e/incidents/server.ts`,
    url: `${baseURL}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: databaseURL,
      INCIDENT_E2E: 'true',
      INCIDENT_E2E_DATABASE_URL: databaseURL,
      INCIDENT_E2E_STATE_DIR: stateDir,
      INCIDENT_E2E_BASE_URL: baseURL,
      NEXTAUTH_SECRET: process.env.INCIDENT_E2E_SECRET,
      APP_URL: baseURL,
      NEXTAUTH_URL: baseURL,
      NEXT_INTERNAL_APP_URL: baseURL,
      AUTH_PROVIDERS: 'credentials',
      ANALYTICS_ENABLED: 'false',
      NEXT_PUBLIC_MATOMO_URL: '',
      NEXT_PUBLIC_MATOMO_SITE_ID: '',
      // FEATURE_TEAM_API_KEY is a feature flag for the test server, not a secret.
      // bearer:disable javascript_lang_hardcoded_secret
      FEATURE_TEAM_API_KEY: 'true',
      FEATURE_TEAM_WEBHOOK: 'false',
      RETRACED_URL: '',
      SVIX_API_KEY: '',
    },
  },
});
