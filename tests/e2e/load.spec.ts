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

test('a reader can scroll up by touch or wheel while 50 messages per second arrive', async ({ page, context, isMobile }) => {
  await startAs(page, 'Amaro');
  if (isMobile) await page.goto('./#/profile');
  await page.getByRole('button', { name: /Demo Studio/ }).first().click();
  const studio = page.getByRole('dialog');
  await studio.getByRole('radio', { name: /5\.000/ }).click();
  await studio.getByRole('button', { name: /^50\/s$/ }).click();
  await page.keyboard.press('Escape');
  if (isMobile) await page.goto('./#/global');
  await page.waitForTimeout(2000);

  const scroller = page.locator('.mlist__scroller');
  const box = (await scroller.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  if (isMobile) {
    // A slow finger drag downwards, as a real reader would do it.
    const cdp = await context.newCDPSession(page);
    const y = Math.round(box.y + 80);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let d = 6; d <= 360; d += 6) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + d }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    // Small trackpad-like steps, each below the distance that alone would leave the live end.
    await page.mouse.move(x, box.y + box.height / 2);
    for (let i = 0; i < 16; i++) {
      await page.mouse.wheel(0, -30);
      await page.waitForTimeout(16);
    }
  }

  // The list stops following, keeps the reader's place and counts what is new.
  await expect(page.getByRole('button', { name: /neue Nachricht/ })).toBeVisible();
  const first = await scroller.evaluate((sc) => {
    const top = sc.getBoundingClientRect().top;
    const el = [...sc.querySelectorAll<HTMLElement>('[data-id]')].find((e) => e.getBoundingClientRect().top >= top + 40)!;
    return { id: el.dataset.id!, y: el.getBoundingClientRect().top, dist: sc.scrollHeight - sc.scrollTop - sc.clientHeight };
  });
  expect(first.dist).toBeGreaterThan(200);
  await page.waitForTimeout(1500);
  const y2 = await page.locator(`[data-id="${first.id}"]`).evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(y2 - first.y)).toBeLessThan(4);
});
