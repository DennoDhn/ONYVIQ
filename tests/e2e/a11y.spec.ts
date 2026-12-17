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

for (const path of ['global', 'rooms', 'private', 'profile']) {
  test(`no serious axe violations (incl. contrast) on ${path}`, async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.goto(`./#/${path}`);
    await page.waitForTimeout(500);
    expect(await seriousViolations(page)).toEqual([]);
  });
}

test('light theme (Arctic Platinum) passes contrast on global', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/profile');
  await page.getByRole('radio', { name: /Arctic Platinum/ }).or(page.getByRole('button', { name: /Arctic Platinum/ })).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'arctic-platinum');
  await page.goto('./#/global');
  await page.waitForTimeout(500);
  expect(await seriousViolations(page)).toEqual([]);
});

test('welcome screen has no serious axe violations', async ({ page }) => {
  await page.goto('./#/welcome');
  expect(await seriousViolations(page)).toEqual([]);
});
