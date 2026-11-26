import { expect, test } from '@playwright/test';
import { openDb, resetDb } from '../../src/server/db';

// Each test starts from the seeded Maple Street Bakery page, in the same database the server uses.
test.beforeEach(() => {
  const db = openDb(process.env.E2E_DB_PATH!);
  resetDb(db);
  db.close();
});

test('hand edit to Monday hours survives a reload', async ({ page }) => {
  await page.goto('/');

  const hours = page.getByRole('region', { name: 'Hours' });
  const mondayRow = hours.getByRole('row', { name: /Monday/ });
  await expect(mondayRow).not.toContainText('Closed');

  await hours.getByRole('button', { name: 'Select Hours section' }).click();
  await page.getByRole('toolbar', { name: 'Hours actions' }).getByRole('button', { name: 'Edit' }).click();

  const sheet = page.getByRole('dialog', { name: 'Edit Hours' });
  await sheet.getByRole('group', { name: 'Monday' }).getByLabel('Closed', { exact: true }).check();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();

  await page.reload();
  await expect(page.getByRole('region', { name: 'Hours' }).getByRole('row', { name: /Monday/ })).toContainText('Closed');
});

test('assistant closes Mondays, undo reopens them after a reload', async ({ page }) => {
  await page.goto('/');

  const hours = page.getByRole('region', { name: 'Hours' });
  await expect(hours.getByRole('row', { name: /Monday/ })).not.toContainText('Closed');

  await page.getByRole('button', { name: 'Ask the assistant to change your page' }).click();
  await page.getByRole('textbox', { name: 'Message to the assistant' }).fill('we are closed Mondays now');
  await page.getByRole('button', { name: 'Send' }).click();

  const changeBar = page.getByRole('status').filter({ hasText: 'Assistant changed' });
  await expect(changeBar).toBeVisible();
  await expect(page.getByRole('region', { name: 'Hours' }).getByRole('row', { name: /Monday/ })).toContainText('Closed');

  await changeBar.getByRole('button', { name: 'Undo' }).click();
  await expect(changeBar).toBeHidden();

  await page.reload();
  await expect(page.getByRole('region', { name: 'Hours' }).getByRole('row', { name: /Monday/ })).not.toContainText('Closed');
});
