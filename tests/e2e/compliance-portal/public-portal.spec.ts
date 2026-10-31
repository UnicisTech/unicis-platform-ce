/**
 * E2E: public Compliance Portal (no login needed)
 *
 * Prerequisites:
 *  - An enabled portal on an entitled (Premium/Ultimate) team. Set its slug in
 *    PORTAL_SLUG (default "qxg2gtphdz4y"), and enable at least one framework.
 *  - A disabled or unknown slug is used for the 404 check.
 *
 * Run: npx playwright test tests/e2e/compliance-portal --project=chromium
 */
import { expect, test, type Page } from '@playwright/test';

const SLUG = process.env.PORTAL_SLUG ?? 'qxg2gtphdz4y';
const VIEWPORTS = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

const hasHorizontalOverflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1
  );

test.describe('Public Compliance Portal', () => {
  test('unknown slug returns 404', async ({ page }) => {
    const res = await page.goto('/compliance/aaaaaaaaaaaa');
    expect(res?.status()).toBe(404);
  });

  test('shows team name, frameworks with assurance badges and legend', async ({
    page,
  }) => {
    await page.goto(`/compliance/${SLUG}?lang=en`);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText('Self-assessed').first()).toBeVisible();
    await expect(page.getByText('Implemented').first()).toBeVisible();
    await expect(page.getByText('Not performed').first()).toBeVisible();
    await expect(page.getByText('Not applicable').first()).toBeVisible();
    await expect(
      page.locator('img[src*="/images/frameworks/"]').first()
    ).toBeVisible();
  });

  test('never shows raw translation keys', async ({ page }) => {
    await page.goto(`/compliance/${SLUG}?lang=en`);
    const body = await page.locator('body').innerText();
    expect(body).not.toMatch(/\b(CONTROLS|ASSURANCE|PRIVACY|MARKS)\.[A-Z-]+/);
    expect(body).not.toMatch(/\bcontrols\.[a-z-]+\b/);
  });

  test('powered-by shows the logo, tagline and a new-tab Learn more link', async ({
    page,
  }) => {
    await page.goto(`/compliance/${SLUG}?lang=en`);
    const footer = page.locator('footer');
    await expect(
      footer.getByRole('img', { name: 'Unicis.Tech' })
    ).toBeVisible();
    await expect(footer.getByText('Powered by')).toBeVisible();
    await expect(
      footer.getByRole('link', { name: 'Unicis.Tech' }).first()
    ).toHaveAttribute('href', 'https://www.unicis.tech/');
    await expect(
      footer.getByText(
        'Open-Source GRC for Startups & SMEs. Stop losing deals to the trust gap.'
      )
    ).toBeVisible();
    const learnMore = footer.getByRole('link', { name: 'Learn more' });
    await expect(learnMore).toHaveAttribute(
      'href',
      'https://www.unicis.tech/platform/'
    );
    await expect(learnMore).toHaveAttribute('target', '_blank');
    await expect(learnMore).toHaveAttribute('rel', /noopener/);
  });

  test('certificate downloads are a plain 404 when nothing is offered', async ({
    request,
  }) => {
    const res = await request.get(
      `/api/compliance/${SLUG}/certificates/not-a-framework`
    );
    expect(res.status()).toBe(404);
    const unknown = await request.get(
      '/api/compliance/aaaaaaaaaaaa/certificates/mvsp'
    );
    expect(unknown.status()).toBe(404);
  });

  test('?lang= switches the language', async ({ page }) => {
    await page.goto(`/compliance/${SLUG}?lang=de`);
    await expect(page.locator('html')).toHaveAttribute('lang', /^de/);
    await expect(page.getByText('Umgesetzt').first()).toBeVisible();
  });

  test('search and status filter narrow the controls table', async ({
    page,
  }) => {
    await page.goto(`/compliance/${SLUG}?lang=en`);
    const toggle = page.getByText(/Show all \d+ controls/);
    if (await toggle.count()) await toggle.first().click();
    const rows = page.locator('table tbody tr');
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    await page
      .getByRole('button', { name: 'Implemented', exact: true })
      .first()
      .click();
    expect(await rows.count()).toBeLessThanOrEqual(before);
    await page
      .getByRole('button', { name: 'All', exact: true })
      .first()
      .click();
    await page.getByPlaceholder('Search controls').first().fill('zzzzzz-none');
    await expect(page.getByText('No controls match.').first()).toBeVisible();
  });

  test('dark theme can be selected and survives reload', async ({ page }) => {
    await page.goto(`/compliance/${SLUG}?lang=en`);
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow and a readable controls table at ${vp.name} (${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`/compliance/${SLUG}?lang=en`);
      const toggle = page.getByText(/Show all \d+ controls/);
      if (await toggle.count()) await toggle.first().click();
      expect(await hasHorizontalOverflow(page)).toBe(false);

      // The control title must get most of the row, not a sliver
      const table = page.locator('table').first();
      await expect(table).toBeVisible();
      const widths = await table
        .locator('tbody tr')
        .first()
        .locator('td')
        .evaluateAll((tds) =>
          tds.map((td) => td.getBoundingClientRect().width)
        );
      if (widths.length === 3) {
        expect(widths[1]).toBeGreaterThan(widths[0]);
        expect(widths[1]).toBeGreaterThan(widths[2] * 2);
      }
    });
  }
});
