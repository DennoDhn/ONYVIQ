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

test('a press opens the message under the finger, even when others arrive before it is released', async ({ page, isMobile }) => {
  await startAs(page, 'Amaro');
  if (isMobile) await page.goto('./#/profile');
  await page.getByRole('button', { name: /Demo Studio/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^10\/s$/ }).click();
  await page.keyboard.press('Escape');
  if (isMobile) await page.goto('./#/global');
  await page.waitForTimeout(2000);
  const box = (await page.locator('.mlist__scroller').boundingBox())!;
  /** The message at a point; with `text` only well inside its words, not on a link in them. */
  const under = ([x, y]: number[], text = false) =>
    page.evaluate(
      ([a, b, inside]) => {
        const hits = (inside ? [-5, 0, 5] : [0]).map((d) => document.elementFromPoint(a as number, (b as number) + d));
        const ids = hits.map((e) => (inside && (!e?.closest('.msg__text') || e.closest('button')) ? null : e?.closest<HTMLElement>('[data-id]')?.dataset.id));
        return ids.every((v) => v === ids[0]) ? ids[0] : null;
      },
      [x, y, text] as const,
    );
  // Press on a text in the middle of the list, wherever it is just now.
  let at = [0, 0];
  let id: string | null | undefined;
  for (let k = 0; !id && k < 40; k++) {
    if (k) {
      // Missed: let go elsewhere, so that nothing opens.
      await page.mouse.move(box.x + 5, box.y - 5);
      await page.mouse.up();
    }
    at = [box.x + 90, box.y + box.height / 2 + (k % 20) * 7];
    await page.mouse.move(at[0]!, at[1]!);
    await page.mouse.down();
    id = await under(at, true);
  }
  expect(id).toBeTruthy();
  await page.waitForTimeout(500);
  expect(await under(at)).toBe(id);
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Afterwards the list goes on at its end.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.locator('.mlist__scroller').evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight)).toBeLessThan(5);
});
