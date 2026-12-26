import { expect, test } from '@playwright/test';

test('Entry, login and signup fit the actual scroll container', async ({ page }) => {
  await page.goto('./');
  for (const view of ['start', 'login', 'register']) {
    if (view !== 'start') {
      await page.getByRole('button', { name: view === 'login' ? 'Anmelden' : 'Mit Einladung registrieren', exact: true }).click();
      await expect(page.locator('.register')).toBeVisible();
    }
    await expect(page.locator('.legal a')).toHaveCount(3);
    for (const width of [320, 360, 375, 393, 430, 844]) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 812 });
      await expect.poll(() => page.locator('.welcome').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    }
    if (view === 'register') {
      const link = page.locator('.check a');
      await expect(link).toHaveAttribute('href', '/entwurf-nutzungsbedingungen.html');
      const response = await page.request.get('/entwurf-nutzungsbedingungen.html');
      expect(await response.text()).toContain('Interner Entwurf');
    }
    if (view !== 'start') {
      await page.goBack();
      await expect(page.locator('.welcome__brand')).toBeVisible();
    }
  }
});
