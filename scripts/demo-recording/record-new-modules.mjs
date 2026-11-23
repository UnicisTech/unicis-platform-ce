#!/usr/bin/env node
/**
 * Records a real browser session of the Incident Management, Policy Lifecycle
 * Management and Compliance Portal modules and produces a .webm that
 * convert-to-gif.sh turns into a README GIF.
 *
 * The team must be on the Premium or Ultimate plan and hold some incidents,
 * published policies and an enabled portal. It runs in two passes: a warm-up
 * pass (not recorded) signs in and loads every page once, so the recorded pass
 * has no login screen and no loading spinners.
 *
 * Usage:
 *   DEMO_URL=http://localhost:4002 \
 *   DEMO_EMAIL=demo-account@example.com \
 *   DEMO_PASSWORD=... \
 *   DEMO_TEAM=unicis-demo \
 *   node scripts/demo-recording/record-new-modules.mjs
 *
 * Never commit credentials — pass them as environment variables.
 */

import { chromium } from 'playwright';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RECORDINGS_DIR = path.join(__dirname, 'recordings');
const { DEMO_URL, DEMO_EMAIL, DEMO_PASSWORD } = process.env;
const DEMO_TEAM = process.env.DEMO_TEAM || 'unicis-demo';

if (!DEMO_URL || !DEMO_EMAIL || !DEMO_PASSWORD) {
  console.error('Set DEMO_URL, DEMO_EMAIL and DEMO_PASSWORD.');
  process.exit(1);
}

const VIEWPORT = { width: 1440, height: 900 };
const team = (suffix) => `${DEMO_URL}/teams/${DEMO_TEAM}${suffix}`;
const pause = (page, ms) => page.waitForTimeout(ms);

// A visible cursor: Playwright videos do not draw the mouse pointer.
const CURSOR = () => {
  // Hide the Next.js dev-mode indicator and error overlay badge.
  const hide = document.createElement('style');
  hide.textContent = 'nextjs-portal{display:none!important}';
  document.addEventListener('DOMContentLoaded', () =>
    document.head.appendChild(hide)
  );
  const dot = document.createElement('div');
  dot.style.cssText =
    'position:fixed;z-index:2147483647;pointer-events:none;width:18px;height:18px;' +
    'border-radius:50%;background:rgba(37,99,235,.35);border:2px solid #2563eb;' +
    'transform:translate(-50%,-50%);transition:transform .08s,background .08s;left:-40px;top:-40px';
  const attach = () => document.documentElement.appendChild(dot);
  document.documentElement
    ? attach()
    : addEventListener('DOMContentLoaded', attach);
  addEventListener(
    'mousemove',
    (e) => {
      dot.style.left = `${e.clientX}px`;
      dot.style.top = `${e.clientY}px`;
    },
    true
  );
  addEventListener(
    'mousedown',
    () => (dot.style.background = 'rgba(37,99,235,.8)'),
    true
  );
  addEventListener(
    'mouseup',
    () => (dot.style.background = 'rgba(37,99,235,.35)'),
    true
  );
};

/** Glide the pointer to an element, then click it. */
async function click(page, locator, { settle = 700 } = {}) {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Element has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 28,
  });
  await pause(page, 250);
  await page.mouse.down();
  await page.mouse.up();
  await pause(page, settle);
}

async function hover(page, locator, ms = 900) {
  const box = await locator.first().boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 24,
    });
  }
  await pause(page, ms);
}

async function smoothScroll(page, dy, steps = 24) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await pause(page, 24);
  }
  await pause(page, 600);
}

async function signIn(page) {
  await page.goto(`${DEMO_URL}/auth/login`);
  await page.fill('input[name="email"]', DEMO_EMAIL);
  await page.fill('input[name="password"]', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/teams/, { timeout: 60000 });
}

async function main() {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
  const stateFile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'unicis-demo-')),
    'state.json'
  );
  const browser = await chromium.launch();

  // ── Pass 1: warm up (not recorded) ─────────────────────────────────────────
  console.log('Warming up pages...');
  const warmCtx = await browser.newContext({ viewport: VIEWPORT });
  const warm = await warmCtx.newPage();
  warm.setDefaultTimeout(90000);
  await signIn(warm);
  let portalUrl = '';
  for (const suffix of [
    '/dashboard',
    '/incident-management',
    '/tasks/1',
    '/documentation',
    '/compliance-portal',
  ]) {
    await warm.goto(team(suffix), { waitUntil: 'domcontentloaded' });
    await warm.waitForSelector('main, [role="tablist"], h1, table', {
      timeout: 90000,
    });
    await pause(warm, 2500);
    if (suffix === '/compliance-portal') {
      portalUrl = await warm
        .locator('input[value*="/compliance/"]')
        .first()
        .inputValue();
    }
  }
  if (portalUrl) {
    await warm.goto(portalUrl, { waitUntil: 'domcontentloaded' });
    await pause(warm, 3000);
  }
  await warmCtx.storageState({ path: stateFile });
  await warmCtx.close();

  // ── Pass 2: record ─────────────────────────────────────────────────────────
  console.log('Recording...');
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    storageState: stateFile,
    recordVideo: { dir: RECORDINGS_DIR, size: VIEWPORT },
  });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);

  try {
    // 1. Dashboard: task overview with the INC and PLM rows
    await page.goto(team('/dashboard'), { waitUntil: 'domcontentloaded' });
    await page.getByText('Task overview by module').waitFor();
    await pause(page, 1800);
    await hover(page, page.locator('span', { hasText: /^INC$/ }), 1400);

    // 2. Cybersecurity & compliance tab → incident panel
    await click(
      page,
      page.getByRole('tab', { name: 'Cybersecurity & compliance' })
    );
    await smoothScroll(page, 520);
    await hover(page, page.getByText('Open incidents').first(), 1800);

    // 3. Incident Management list
    await click(
      page,
      page.getByRole('link', { name: /^Incident Management/ }).first(),
      {
        settle: 1800,
      }
    );
    await page.getByRole('table').waitFor();
    await click(page, page.getByRole('button', { name: /Filter by severity/ }));
    await click(page, page.getByRole('option', { name: 'Critical' }));
    await page.keyboard.press('Escape');
    await pause(page, 1600);

    // 4. Open the incident report on its task, then step through the form
    await click(page, page.getByRole('link', { name: /INC-1/ }).first(), {
      settle: 1800,
    });
    await click(page, page.getByRole('tab', { name: 'Incident Report' }));
    await pause(page, 1500);
    await click(
      page,
      page.getByRole('button', { name: 'Edit incident report' })
    );
    await pause(page, 1400);
    await click(page, page.getByRole('button', { name: 'Next' }));
    await pause(page, 1200);
    await click(page, page.getByRole('button', { name: 'Next' }));
    await pause(page, 1200);
    await click(page, page.getByRole('button', { name: 'Close' }).first());

    // 5. Policy Lifecycle Management
    await click(
      page,
      page.getByRole('link', { name: /^Policy Lifecycle Management/ }).first(),
      {
        settle: 1800,
      }
    );
    await page.getByText('Access Control Policy').first().waitFor();
    await pause(page, 1200);
    await click(page, page.getByText('Access Control Policy').first(), {
      settle: 2200,
    });
    await click(page, page.getByRole('tab', { name: 'History' }), {
      settle: 1500,
    });
    await click(page, page.getByRole('tab', { name: 'Approvals' }), {
      settle: 1500,
    });

    // 6. Compliance Portal settings → public page
    await page.goto(team('/compliance-portal'), {
      waitUntil: 'domcontentloaded',
    });
    await page.getByText('Public link').waitFor();
    await pause(page, 1500);
    await smoothScroll(page, 360);
    await pause(page, 800);
    if (portalUrl) {
      await page.goto(portalUrl, { waitUntil: 'domcontentloaded' });
      await page.getByText('Compliance Portal').first().waitFor();
      await pause(page, 1800);
      await smoothScroll(page, 360);
      await pause(page, 1500);
    }
  } finally {
    await ctx.close(); // finalises the video
    await browser.close();
    fs.rmSync(path.dirname(stateFile), { recursive: true, force: true });
  }
  console.log(`Recording saved under: ${RECORDINGS_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
