import { expect, test } from '@playwright/test';
import { startAs } from './helpers';

test('adult: accept an incoming contact request, then write privately', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/private');
  await page.getByRole('radio', { name: /Anfragen/ }).or(page.getByRole('button', { name: /Anfragen/ })).first().click();
  await page.locator('.conv-item').first().click();
  await page.getByRole('button', { name: 'Annehmen' }).click();
  const input = page.locator('.composer__input').first();
  await expect(input).toBeEnabled();
  await input.fill('Hallo aus dem E2E-Test');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.locator('[data-id]').filter({ hasText: 'Hallo aus dem E2E-Test' })).toBeVisible();
});

test('youth: no private messages, no image controls, separate global', async ({ page }) => {
  await startAs(page, 'Jonte');
  await expect(page.getByRole('heading', { name: /14–17/ }).first()).toBeVisible();
  await page.goto('./#/private');
  await expect(page.getByText('Private Nachrichten sind hier nicht verfügbar')).toBeVisible();
  await expect(page.locator('.composer__input')).toHaveCount(0);
  await page.goto('./#/council');
  await expect(page.getByRole('heading', { name: /Council/ })).toHaveCount(0);
});
