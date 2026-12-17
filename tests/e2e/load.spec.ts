import { expect, test } from '@playwright/test';
import { startAs } from './helpers';

test.describe('load (local simulation)', () => {
  test.skip(({ isMobile }) => isMobile, 'measured once on desktop');

  test('5,000-person scenario with 50/s and a 100/s burst keeps the DOM bounded and the UI responsive', async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.getByRole('button', { name: 'Demo Studio' }).first().click();
    const studio = page.getByRole('dialog');
    await studio.getByRole('radio', { name: /5\.000/ }).click();
    await studio.getByRole('button', { name: /^50\/s$/ }).click();
    await page.waitForTimeout(4000);
    await studio.getByRole('button', { name: /Burst 100\/s/ }).click();
    await page.waitForTimeout(3500);

    // Measured value is shown separately from the configured one.
    await expect(studio.getByText('Konfiguriert')).toBeVisible();
    await expect(studio.getByText('Gemessen verarbeitet')).toBeVisible();
    const processed = Number((await studio.locator('.metrics__value').nth(1).innerText()).replace(/\D/g, ''));
    expect(processed).toBeGreaterThan(10);

    await page.keyboard.press('Escape');
    const rows = await page.locator('.mlist [data-id]').count();
    expect(rows).toBeLessThanOrEqual(320);

    // The composer still reacts promptly under load.
    const input = page.locator('.composer__input').first();
    const t0 = Date.now();
    await input.fill('Noch da?');
    await expect(input).toHaveValue('Noch da?');
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});
