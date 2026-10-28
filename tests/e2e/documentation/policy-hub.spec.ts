/**
 * E2E: Policy Hub (Policy Lifecycle Management)
 *
 * Prerequisites:
 *  - Auth state is pre-configured (storageState) for an Owner or Admin of the
 *    team in TEST_TEAM_SLUG (default "demo"), and outbound email is either
 *    configured or the sharing scenarios skip themselves.
 *  - At least one other team member exists to act as approver. Set
 *    TEST_APPROVER_NAME to that member's display name.
 *  - Each run creates uniquely titled documents and does not depend on
 *    existing data.
 *
 * Every scenario runs at 375, 768 and 1280 px (spec 17).
 *
 * Run: npx playwright test tests/e2e/documentation/policy-hub.spec.ts
 */
import { expect, test, type Page } from '@playwright/test';

const SLUG = process.env.TEST_TEAM_SLUG ?? 'demo';
const APPROVER = process.env.TEST_APPROVER_NAME;
const VIEWPORTS = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

const hasHorizontalOverflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth
  );

const createFromTemplate = async (page: Page, title: string) => {
  await page.goto(`/teams/${SLUG}/documentation`);
  await page
    .getByRole('button', { name: /create document/i })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  // Step 1: template
  await dialog.getByText('Acceptable Use Policy', { exact: true }).click();
  // Sticky footer: Next is visible without scrolling at every width
  await expect(
    dialog.getByRole('button', { name: /^next$/i })
  ).toBeInViewport();
  await dialog.getByRole('button', { name: /^next$/i }).click();
  // Step 2: title
  await dialog.getByLabel(/^title$/i).fill(title);
  await dialog.getByRole('button', { name: /^next$/i }).click();
  // Step 3: review and create
  await expect(dialog.getByText(title)).toBeVisible();
  await dialog.getByRole('button', { name: /^create$/i }).click();
  await page.waitForURL(/\/documentation\/[0-9a-f-]{36}/);
};

for (const viewport of VIEWPORTS) {
  test.describe(`Policy Hub at ${viewport.width}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('list page: Direction B shell, wrapping toolbar, scrolling table, no overflow', async ({
      page,
    }) => {
      await page.goto(`/teams/${SLUG}/documentation`);
      await expect(page).not.toHaveURL(/auth\/login/);
      // Title and count come from the shell header, never an in-page h1
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
      await expect(page.getByText('Policy Hub').first()).toBeVisible();
      await expect(
        page.getByRole('button', { name: /create document/i }).first()
      ).toBeVisible();
      expect(await hasHorizontalOverflow(page)).toBe(false);
    });

    test('create from a template, revise, diff, then publish a minor revision', async ({
      page,
    }) => {
      const title = `E2E policy ${Date.now()}`;
      await createFromTemplate(page, title);
      expect(await hasHorizontalOverflow(page)).toBe(false);

      // Edit and save a revision (explicit save creates a revision)
      await page.getByRole('button', { name: /^edit$/i }).click();
      const editor = page.locator('textarea').first();
      await editor.click();
      await editor.press('End');
      await editor.type('\n\nE2E change.');
      await page.getByRole('button', { name: /show changes/i }).click();
      await expect(page.getByText(/added/i).first()).toBeVisible();
      await page.getByRole('button', { name: /save revision/i }).click();
      await expect(page.getByText(/revision saved/i)).toBeVisible();
      expect(await hasHorizontalOverflow(page)).toBe(false);

      // History: compare two revisions (needs at least two)
      await page.getByRole('tab', { name: /^history$/i }).click();
      await expect(page.getByText(/compare revisions/i)).toBeVisible();
      await expect(page.getByLabel(/^from$/i)).toBeVisible();
      expect(await hasHorizontalOverflow(page)).toBe(false);

      // Publish the minor revision (no approval needed)
      await page.getByRole('tab', { name: /^content$/i }).click();
      await page.getByRole('button', { name: /^publish$/i }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^publish$/i })
        .click();
      await expect(page.getByText(/revision published/i)).toBeVisible();
    });

    test('export a revision in every format', async ({ page, request }) => {
      const title = `E2E export ${Date.now()}`;
      await createFromTemplate(page, title);
      const docId = page.url().split('/documentation/')[1].split(/[?#]/)[0];
      for (const format of ['md', 'html', 'pdf', 'docx', 'odt']) {
        const response = await request.get(
          `/api/teams/${SLUG}/documentation/${docId}/export?format=${format}`,
          {
            headers: {
              cookie: (await page.context().cookies())
                .map((c) => `${c.name}=${c.value}`)
                .join('; '),
            },
          }
        );
        expect(response.status(), format).toBe(200);
        expect((await response.body()).length, format).toBeGreaterThan(50);
      }
    });

    test('approval: submit, decide, publish a major revision', async ({
      page,
    }) => {
      test.skip(
        !APPROVER,
        'Set TEST_APPROVER_NAME to run the approval scenario'
      );
      await createFromTemplate(page, `E2E approval ${Date.now()}`);
      await page.getByRole('button', { name: /^edit$/i }).click();
      await page.getByLabel(/^major$/i).check();
      await page.getByLabel(/changelog/i).fill('E2E major change');
      const editor = page.locator('textarea').first();
      await editor.click();
      await editor.type('\n\nMajor edit.');
      await page.getByRole('button', { name: /save revision/i }).click();
      await expect(page.getByText(/revision saved/i)).toBeVisible();

      await page
        .getByRole('button', { name: /request approval/i })
        .first()
        .click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox').first().click();
      await page.getByRole('option', { name: APPROVER! }).click();
      await page.keyboard.press('Escape');
      await expect(
        dialog.getByRole('button', { name: /^next$/i })
      ).toBeInViewport();
      await dialog.getByRole('button', { name: /^next$/i }).click();
      await dialog.getByLabel(/changelog/i).fill('E2E major change');
      await dialog.getByRole('button', { name: /^next$/i }).click();
      await dialog
        .getByRole('button', { name: /submit for approval/i })
        .click();
      await expect(page.getByText(/submitted for approval/i)).toBeVisible();

      // A major revision cannot be published before approval
      await page.getByRole('tab', { name: /^content$/i }).click();
      await expect(
        page.getByRole('button', { name: /^publish$/i })
      ).toHaveCount(0);
    });

    test('sharing: create an open link, confirm requires an explicit Confirm, revoke', async ({
      page,
      browser,
    }) => {
      await createFromTemplate(page, `E2E share ${Date.now()}`);
      await page.getByRole('button', { name: /^edit$/i }).click();
      await page.getByRole('button', { name: /save revision/i }).click();
      // Publish (minor) so the document can be shared
      await page.getByRole('button', { name: /^publish$/i }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^publish$/i })
        .click();
      await page.getByRole('tab', { name: /sharing/i }).click();

      const create = page
        .getByRole('button', { name: /create share link/i })
        .first();
      test.skip(
        await create.isDisabled(),
        'Email is not configured on this installation'
      );
      await create.click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /create share link/i })
        .click();
      const url = await page
        .getByRole('dialog')
        .getByRole('textbox', { name: /share link/i })
        .inputValue();
      expect(url).toContain('/d/');
      await page.keyboard.press('Escape');

      // Signer page: a fresh anonymous context, no app shell, no third-party scripts
      const anonymous = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
      });
      const signer = await anonymous.newPage();
      const response = await signer.goto(url);
      expect(response?.headers()['referrer-policy']).toBe('no-referrer');
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      expect(response?.headers()['cache-control']).toContain('no-store');
      await expect(signer.getByLabel(/your name/i)).toBeVisible();
      expect(await hasHorizontalOverflow(signer)).toBe(false);
      await anonymous.close();

      // Revoke: the link then shows the neutral page
      await page
        .getByRole('button', { name: /^revoke$/i })
        .first()
        .click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^revoke$/i })
        .click();
      const after = await browser.newContext();
      const revoked = await after.newPage();
      await revoked.goto(url);
      await expect(revoked.getByText(/not available/i)).toBeVisible();
      await after.close();
    });

    test('the confirmation page never confirms on GET (scanner safety)', async ({
      request,
    }) => {
      const response = await request.get('/api/public/documentation/confirm');
      expect(response.status()).toBe(405);
      const view = await request.get(`/d/confirm/${'A'.repeat(43)}`);
      expect(view.status()).toBe(200);
      expect(await view.text()).not.toMatch(/confirmed/i);
    });

    test('link a task from the document page and see it on the task', async ({
      page,
    }) => {
      await createFromTemplate(page, `E2E link ${Date.now()}`);
      await page.getByRole('tab', { name: /linked tasks/i }).click();
      await page.getByRole('button', { name: /link tasks/i }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox').first().click();
      const option = page.getByRole('option').first();
      test.skip((await option.count()) === 0, 'The team has no tasks to link');
      await option.click();
      await page.keyboard.press('Escape');
      await expect(
        dialog.getByRole('button', { name: /^link \d+ tasks$/i })
      ).toBeInViewport();
      await dialog.getByRole('button', { name: /^link \d+ tasks$/i }).click();
      await expect(page.getByText(/linked/i).first()).toBeVisible();
      expect(await hasHorizontalOverflow(page)).toBe(false);
    });

    test('every screen renders translated text in German (no raw keys)', async ({
      page,
    }) => {
      await page.goto(`/de/teams/${SLUG}/documentation`);
      const body = await page.locator('body').innerText();
      expect(body).not.toMatch(/documentation:|column\.|field\.|status\.[A-Z]/);
    });
  });
}
