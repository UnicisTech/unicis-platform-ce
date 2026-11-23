import { expect, test } from '@playwright/test';
import {
  createDatabaseClient,
  createFixtureTask,
  readState,
  reportFor,
  statePath,
  readFixtureTask,
  addFixtureAttachment,
  countFixtureAttachments,
} from './fixtures';

const db = createDatabaseClient();
test.afterAll(async () => {
  await db.end();
});

test('auditors can read existing reports and history but cannot create, update or delete them', async ({
  browser,
  request,
}) => {
  const state = readState();
  const task = await createFixtureTask(db, 'Incident auditor visibility');
  const report = reportFor(state.users.member.id);
  const endpoint = `/api/teams/${state.slug}/tasks/${task.taskNumber}/incident`;
  expect(
    (await request.post(endpoint, { data: { nextReport: report } })).status()
  ).toBe(200);
  const context = await browser.newContext({
    storageState: statePath('auditor.json'),
  });
  try {
    const page = await context.newPage();
    await page.goto(
      `${process.env.INCIDENT_E2E_BASE_URL}/teams/${state.slug}/incident-management`
    );
    await expect(
      page.getByRole('table', { name: 'Incident reports' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Create incident report', exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole('columnheader', { name: 'Actions', exact: true })
    ).toHaveCount(0);
    await page.goto(
      `${process.env.INCIDENT_E2E_BASE_URL}/teams/${state.slug}/tasks/${task.taskNumber}`
    );
    await page
      .getByRole('tab', { name: 'Incident Report', exact: true })
      .click();
    await expect(
      page.getByText('Customer portal', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^(Create|Edit) incident report$/ })
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: new RegExp(`^Delete INC-${task.taskNumber}:`),
      })
    ).toHaveCount(0);
    await page.getByRole('tab', { name: 'Activity', exact: true }).click();
    await expect(
      page.getByText('Incident history', { exact: true })
    ).toBeVisible();
    await expect(page.getByText('created', { exact: true })).toBeVisible();
    expect(
      (
        await context.request.patch(
          `${process.env.INCIDENT_E2E_BASE_URL}${endpoint}`,
          { data: { changes: { Status: 'active' } } }
        )
      ).status()
    ).toBe(403);
    expect(
      (
        await context.request.delete(
          `${process.env.INCIDENT_E2E_BASE_URL}${endpoint}`
        )
      ).status()
    ).toBe(403);
    expect(
      (await readFixtureTask(db, task.id)).properties.incident_report
    ).toEqual(report);
  } finally {
    await context.close();
  }
});

test('create, edit, reload and delete an incident through the real interface while preserving the task, attachments and history', async ({
  page,
}) => {
  const state = readState();
  const title = `Incident browser lifecycle ${Date.now()}`;
  const task = await createFixtureTask(db, title, {
    custom: { retained: true },
  });
  await addFixtureAttachment(db, task.id, 'evidence.txt');
  await page.goto(`/teams/${state.slug}/incident-management`);
  await page
    .getByRole('button', { name: 'Create incident report', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: /^Task/ }).click();
  await page.getByRole('combobox').last().fill(title);
  await page.getByRole('option', { name: new RegExp(title) }).click();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  for (const [field, label] of [
    ['Status', 'Pending'],
    ['Classification', 'Confidentiality'],
    ['Attack type', 'Unauthorised access'],
    ['Severity', 'High'],
    ['Reporter', state.users.member.name],
  ]) {
    await dialog
      .getByRole('combobox', { name: new RegExp(`^${field}\\s*\\*?$`) })
      .click();
    await page.getByRole('option', { name: label, exact: true }).click();
  }
  await dialog
    .getByLabel('Asset name', { exact: true })
    .fill('Browser-tested portal');
  await dialog
    .getByLabel('Date of detection', { exact: false })
    .fill('2026-01-15');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await dialog
    .getByLabel(/^Description\s*\*?$/)
    .fill('Incident created through the browser');
  await dialog.getByLabel(/^Scope\s*\*?$/).fill('Customer records');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  const save = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/tasks/${task.taskNumber}/incident`) &&
      response.request().method() === 'POST'
  );
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await save).status()).toBe(200);
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('table', { name: 'Incident reports' })
  ).toBeVisible();
  const editName = `Edit INC-${task.taskNumber}: ${title}`;
  // Find the created report even when earlier test fixtures occupy page one.
  while (
    !(await page.getByRole('button', { name: editName, exact: true }).count())
  ) {
    const next = page.getByRole('link', { name: 'Go to next page' });
    await expect(next).toHaveAttribute('aria-disabled', 'false');
    await next.click();
  }
  await page.getByRole('button', { name: editName, exact: true }).click();
  await dialog.getByRole('combobox', { name: /^Status/ }).click();
  await page.getByRole('option', { name: 'Active', exact: true }).click();
  for (let step = 0; step < 3; step++)
    await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  const edit = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/tasks/${task.taskNumber}/incident`) &&
      response.request().method() === 'PATCH'
  );
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const edited = await edit;
  expect(edited.status()).toBe(200);
  expect(edited.request().postDataJSON()).toEqual({
    changes: { Status: 'active' },
  });
  await expect(dialog).not.toBeVisible();
  await page.goto(`/teams/${state.slug}/tasks/${task.taskNumber}`);
  await page.getByRole('tab', { name: 'Incident Report', exact: true }).click();
  await expect(
    page.getByText('Browser-tested portal', { exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('tabpanel', { name: 'Incident Details', exact: true })
  ).toContainText('Active');
  await page.getByRole('tab', { name: 'Activity', exact: true }).click();
  await expect(
    page.getByText('Incident history', { exact: true })
  ).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toBeVisible();
  await page
    .getByRole('button', {
      name: `Delete INC-${task.taskNumber}: ${title}`,
      exact: true,
    })
    .click();
  await dialog
    .getByRole('button', { name: 'Close', exact: true })
    .first()
    .click();
  await expect(
    page.getByText('Browser-tested portal', { exact: true })
  ).toBeVisible();
  await page
    .getByRole('button', {
      name: `Delete INC-${task.taskNumber}: ${title}`,
      exact: true,
    })
    .click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Incident Report', exact: true }).click();
  await expect(
    page.getByText('No incident report has been created for this task')
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Activity', exact: true }).click();
  await expect(page.getByText('deleted', { exact: true })).toBeVisible();
  const persisted = await readFixtureTask(db, task.id);
  expect((persisted.properties as Record<string, unknown>).custom).toEqual({
    retained: true,
  });
  expect(await countFixtureAttachments(db, task.id)).toBe(1);
  expect(
    (
      (persisted.properties as Record<string, unknown>)
        .incident_audit_logs as unknown[]
    ).length
  ).toBe(3);
});
