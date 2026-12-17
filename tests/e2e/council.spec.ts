import { expect, test } from '@playwright/test';
import { startAs } from './helpers';

test('member has no council access', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/council');
  await expect(page.getByText('Kein Zugriff')).toBeVisible();
});

test('moderator resolves a case and the audit records it', async ({ page }) => {
  await startAs(page, 'Selin.Nord');
  await page.goto('./#/council');
  await page.locator('.case-row').filter({ hasText: 'Spam' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await dialog.getByRole('button', { name: 'Verwarnung', exact: true }).click();
  await dialog.locator('textarea').fill('Werbung im Global Chat, erste Verwarnung.');
  await dialog.getByRole('button', { name: /und abschließen/ }).click();
  await expect(dialog).toContainText('Gelöst');
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Audit' }).or(page.getByRole('button', { name: 'Audit' })).first().click();
  await expect(page.getByText(/Werbung im Global Chat, erste Verwarnung/).first()).toBeVisible();
});
