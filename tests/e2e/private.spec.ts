import { expect, test } from '@playwright/test';
import { startAs } from './helpers';

test('accept an incoming contact request, then write privately', async ({ page }) => {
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

test('images need the recipient’s consent and arrive covered', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/private/conv-7');
  const offer = page.getByRole('region', { name: 'Bildanfrage' });
  await expect(offer).toBeVisible();
  await expect(page.locator('.msg__image')).toHaveCount(0);
  await offer.getByRole('button', { name: 'Erlauben' }).click();
  await expect(offer).toHaveCount(0);
  // The simulated peer sends one image: covered until the viewer reveals it.
  const cover = page.getByRole('button', { name: /Geschützte Vorschau/ });
  await expect(cover).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.msg__image img')).toHaveCount(0);
  await cover.click();
  await expect(page.locator('.msg__image img')).toHaveCount(1);
  // Consent can be withdrawn from the conversation menu.
  await page.getByRole('button', { name: 'Gesprächsoptionen' }).click();
  await page.getByRole('button', { name: /Keine Bilder mehr von/ }).click();
  await page.getByRole('button', { name: 'Gesprächsoptionen' }).click();
  await expect(page.getByRole('button', { name: /Bilder von .* erlauben/ })).toBeVisible();
});

test('sending images only after the other person agreed', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/private/conv-2');
  await expect(page.getByRole('button', { name: 'Demo-Bild anhängen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gesprächsoptionen' }).click();
  await page.getByRole('button', { name: /Fragen, ob ich Bilder senden darf/ }).click();
  await expect(page.locator('.msg-system').filter({ hasText: /simulierte Zustimmung/ })).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole('button', { name: 'Demo-Bild anhängen' })).toBeVisible();
});

test('turning images off hides open offers; contact requests "Niemandem" withdraws incoming requests', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/profile');
  await page.getByRole('switch', { name: /Bilder in Privatnachrichten empfangen/ }).click();
  await page.getByRole('radiogroup', { name: 'Kontaktanfragen' }).getByRole('radio', { name: 'Niemandem' }).click();
  await page.goto('./#/private/conv-7');
  await expect(page.getByRole('region', { name: 'Bildanfrage' })).toHaveCount(0);
  await page.goto('./#/private');
  await page.getByRole('radio', { name: /^Anfragen/ }).first().click();
  await expect(page.getByText('Keine offenen Anfragen')).toBeVisible();
});

test('Global has no image attachment, and personal registration data is never shown publicly', async ({ page }) => {
  await startAs(page, 'Amaro');
  await expect(page.getByRole('button', { name: 'Demo-Bild anhängen' })).toHaveCount(0);
  await page.goto('./#/profile');
  await expect(page.getByText('Nie öffentlich')).toBeVisible();
});
