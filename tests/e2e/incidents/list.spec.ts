import { expect, test } from '@playwright/test';
import { readFile } from 'fs/promises';
import {
  createDatabaseClient,
  createFixtureTask,
  readState,
  reportFor,
} from './fixtures';

const db = createDatabaseClient();
const prefix = `List smoke ${Date.now()}`;
const taskNumbers: number[] = [];

test.beforeAll(async () => {
  const state = readState();
  for (let index = 0; index < 12; index++) {
    const task = await createFixtureTask(db, `${prefix} ${index + 1}`, {
      incident_report: {
        ...reportFor(state.users.member.id),
        Status: index === 0 ? 'active' : 'pending',
        Severity: index === 0 ? 'critical' : index === 1 ? 'high' : 'low',
        Classification: 'technical_failure',
        AssetName: `Portal ${index + 1}`,
        DateOfDetection: `2026-01-${String(index + 1).padStart(2, '0')}`,
      },
    });
    taskNumbers.push(task.taskNumber);
  }
});
test.afterAll(async () => db.end());

test('incident filters and page size work together without search, sorting or a visible per-page label', async ({
  page,
}) => {
  const state = readState();
  await page.goto(`/teams/${state.slug}/incident-management`);
  const table = page.getByRole('table', { name: 'Incident reports' });
  const rows = table.locator('tbody tr');
  const choosePageSize = async (size: number) => {
    await page.getByRole('combobox', { name: 'Per Page', exact: true }).click();
    await page.getByRole('option', { name: String(size), exact: true }).click();
  };
  const chooseFilter = async (name: string, value: string) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('option', { name: value, exact: true }).click();
    await page.keyboard.press('Escape');
  };
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: 'Sort by', exact: true })
  ).toHaveCount(0);
  await expect(page.getByText('Per Page', { exact: true })).toHaveCount(0);
  await chooseFilter('Filter by classification', 'Technical failure');
  await expect(rows).toHaveCount(10);
  await page.getByRole('link', { name: 'Go to next page' }).click();
  await expect(rows).toHaveCount(2);
  await chooseFilter('Filter by status', 'Active');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(`INC-${taskNumbers[0]}`);
  await expect(
    page.getByRole('navigation', { name: 'pagination' })
  ).toHaveCount(0);
  await chooseFilter('Filter by severity', 'High');
  await expect(table).toContainText('No incidents match the selected filters.');
  await chooseFilter('Filter by severity', 'Clear');
  await expect(rows).toHaveCount(1);
  await chooseFilter('Filter by status', 'Clear');
  await expect(rows).toHaveCount(10);
  await page
    .getByRole('button', { name: 'Filter by severity', exact: true })
    .click();
  await page.getByRole('option', { name: 'Critical', exact: true }).click();
  await page.getByRole('option', { name: 'High', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(2);
  await chooseFilter('Filter by severity', 'Clear');
  await choosePageSize(5);
  await expect(rows).toHaveCount(5);
  await page.getByRole('link', { name: 'Go to next page' }).click();
  await choosePageSize(25);
  await expect(rows).toHaveCount(12);
  await expect(
    page.getByRole('navigation', { name: 'pagination' })
  ).toHaveCount(0);
});

test('incident export downloads all five RM formats and includes all reports despite active filters', async ({
  page,
}, testInfo) => {
  const state = readState();
  await page.goto(`/teams/${state.slug}/incident-management`);
  await page
    .getByRole('button', { name: 'Filter by classification', exact: true })
    .click();
  await page
    .getByRole('option', { name: 'Technical failure', exact: true })
    .click();
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: 'Filter by severity', exact: true })
    .click();
  await page.getByRole('option', { name: 'Critical', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  for (const [label, extension] of [
    ['CSV (.csv)', 'csv'],
    ['Excel (.xlsx)', 'xlsx'],
    ['OpenDocument (.ods)', 'ods'],
    ['HTML', 'html'],
    ['PDF', 'pdf'],
  ]) {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const pendingDownload = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: label, exact: true }).click();
    const download = await pendingDownload;
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`^INCIDENTS_Incident E2E_.*\\.${extension}$`)
    );
    const target = testInfo.outputPath(`incidents.${extension}`);
    await download.saveAs(target);
    const data = await readFile(target);
    expect(data.length).toBeGreaterThan(100);
    if (extension === 'csv') {
      const csv = data.toString('utf8');
      for (const number of taskNumbers)
        expect(csv).toContain(`"INC-${number}"`);
      expect(csv).toContain('"Incident Member"');
      expect(csv).toContain('"Detected"');
    } else if (extension === 'html') {
      expect(data.toString('utf8')).toContain('<table>');
    } else if (extension === 'pdf') {
      expect(data.subarray(0, 5).toString()).toBe('%PDF-');
    } else {
      expect(data.subarray(0, 2).toString()).toBe('PK');
    }
  }
});

test('incident filters, actions and supplied logo fit mobile, tablet and desktop in light and dark mode', async ({
  page,
}, testInfo) => {
  const state = readState();
  await page.goto(`/teams/${state.slug}/incident-management`);
  await expect(
    page.getByRole('button', { name: 'Filter by status', exact: true })
  ).toBeVisible();
  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const dark of [false, true]) {
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle('dark', dark),
        dark
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
      await expect(
        page.getByRole('combobox', { name: 'Per Page', exact: true })
      ).toBeVisible();
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await expect(
        page.getByRole('menuitem', { name: 'Excel (.xlsx)', exact: true })
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
      await page.keyboard.press('Escape');
      await page.screenshot({
        path: testInfo.outputPath(
          `incident-list-${width}-${dark ? 'dark' : 'light'}.png`
        ),
      });
    }
  }
  const logo = page.locator('img[src="/unicis-incident-logo.svg"]').first();
  await expect(logo).toBeVisible();
  expect(
    await logo.evaluate(
      (image) =>
        (image as HTMLImageElement).complete &&
        (image as HTMLImageElement).naturalWidth > 0
    )
  ).toBe(true);
});
