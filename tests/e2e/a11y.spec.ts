import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { startAs } from './helpers';

async function seriousViolations(page: Page) {
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
}

test.beforeEach(async ({ page }) => {
  // Entry animations fade text in; measure contrast on the settled state.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const path of ['global', 'rooms', 'rooms/t-technik', 'rooms/r-austausch', 'rooms/r-debatte', 'private', 'profile']) {
  test(`no serious axe violations (incl. contrast) on ${path}`, async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.goto(`./#/${path}`);
    await page.waitForTimeout(500);
    expect(await seriousViolations(page)).toEqual([]);
  });
}

for (const theme of ['Saphir', 'Platin']) {
  test(`theme ${theme} passes contrast on global and private`, async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.goto('./#/profile');
    await page.getByRole('radio', { name: new RegExp(`^${theme}`) }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    for (const path of ['global', 'private/conv-7']) {
      await page.goto(`./#/${path}`);
      await page.waitForTimeout(500);
      expect(await seriousViolations(page)).toEqual([]);
    }
  });
}

test('registration form has no serious axe violations', async ({ page }) => {
  await page.goto('./#/welcome');
  await page.getByRole('button', { name: /Registrierung ausprobieren/ }).click();
  expect(await seriousViolations(page)).toEqual([]);
});

test('welcome screen has no serious axe violations', async ({ page }) => {
  await page.goto('./#/welcome');
  expect(await seriousViolations(page)).toEqual([]);
});

test('the message list is one stop with Tab; arrows move, Enter opens the actions', async ({ page }) => {
  await startAs(page, 'Amaro');
  await expect(page.locator('.mlist [data-focus]').nth(3)).toBeVisible();
  await expect(page.locator('.mlist [data-focus][tabindex="0"]')).toHaveCount(1);
  await page.locator('.mlist [data-focus][tabindex="0"]').focus();
  const first = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.focus);
  await page.keyboard.press('ArrowUp');
  const second = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.focus);
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a phone held sideways and 200 % zoom keep the conversation readable', async ({ page }) => {
  await startAs(page, 'Amaro');
  for (const [width, height, min] of [[844, 390, 180], [640, 400, 220], [640, 360, 185], [320, 568, 220], [320, 480, 150]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await page.locator('.mlist').boundingBox())!.height).toBeGreaterThanOrEqual(min);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // Every place in the navigation is there, with its whole label.
    const cut = await page.locator('.tabbar__label').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || !r.width; }).length);
    expect(cut, `${width} × ${height}`).toBe(0);
  }
});

test('broken links lead back into the app instead of a blank page', async ({ page }) => {
  await startAs(page, 'Amaro');
  for (const hash of ['#/rooms/%E0%A4%A', '#/private/unbekannt', '#/nirgendwo', '#/council/xyz']) {
    await page.goto(`./${hash}`);
    await expect(page.locator('.app')).toBeVisible();
    await expect(page.getByText('Das hat nicht geklappt')).toHaveCount(0);
  }
});
