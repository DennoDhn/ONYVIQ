/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';
import { composer, startAs } from './helpers';

/**
 * Visual regression for the ECLIPSE design language.
 *
 * Pixel snapshots differ between machines (font hinting, GPU blur), so these
 * checks sample real rendered pixels at points whose colour follows from the
 * geometry alone: where the send blade is metal and where it must stay open,
 * and they assert the curved shapes and state changes in the DOM.
 */

type RGBA = [number, number, number, number];

/** Reads rendered pixels of `target` at fractional positions [fx, fy]. */
async function samplePixels(page: Page, target: Locator, points: [number, number][]): Promise<RGBA[]> {
  const png = (await target.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(
    async ({ png, points }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return points.map(([fx, fy]) => Array.from(ctx.getImageData(Math.round(fx * (img.width - 1)), Math.round(fy * (img.height - 1)), 1, 1).data) as RGBA);
    },
    { png, points },
  );
}

const luminance = ([r, g, b]: RGBA) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startAs(page, 'Amaro');
  await page.goto('./#/global');
});

test('send blade is a curved champagne-metal form, not a rectangle or circle', async ({ page }) => {
  const send = page.getByRole('button', { name: 'Senden' });
  await expect(send).toHaveClass(/ec-send/);

  // The silhouette is a Bézier blade ending in an arc. Texture rects only
  // exist inside the blade clip, never as a shape of their own.
  const d = await send.locator('svg path').first().getAttribute('d');
  expect(d).toMatch(/C/);
  expect(d).toMatch(/A/);
  expect(await send.locator('svg rect:not(defs rect, [clip-path] rect), svg circle:not(defs circle)').count()).toBe(0);

  await composer(page).fill('Glanzprobe');
  await expect(send).toHaveClass(/is-ready/);
  const [body, topLeft, topRight] = await samplePixels(page, send, [
    [0.76, 0.5], // inside the metal body
    [0.02, 0.06], // in front of the rising curve: open, the field shows through
    [0.995, 0.02], // outside the rounded nose
  ]);
  // Metal: bright and warm (red ≥ green ≥ blue), like champagne titanium.
  expect(luminance(body)).toBeGreaterThan(150);
  expect(body[0]).toBeGreaterThanOrEqual(body[1]);
  expect(body[1]).toBeGreaterThanOrEqual(body[2]);
  // A rectangle or pill would fill these corners with metal as well.
  expect(luminance(topLeft)).toBeLessThan(luminance(body) - 70);
  expect(luminance(topRight)).toBeLessThan(luminance(body) - 70);
});

test('send blade states: disabled, ready, sending feedback', async ({ page }) => {
  const send = page.getByRole('button', { name: 'Senden' });
  await expect(send).toBeDisabled();
  await composer(page).fill('Zustandsprobe');
  await expect(send).toBeEnabled();
  await expect(send).toHaveClass(/is-ready/);
  await send.click();
  await expect(send).toHaveClass(/is-sending/);
  await expect(send).not.toHaveClass(/is-sending/, { timeout: 3000 });
  await expect(page.locator('[data-id]').filter({ hasText: 'Zustandsprobe' })).toHaveCount(1);
});

test('header and navigation share the curved light edge', async ({ page, isMobile }) => {
  const head = page.locator('.ec-head').first();
  await expect(head).toBeVisible();
  const edge = head.locator('.ec-l-line');
  await expect(edge).toHaveCount(1);
  expect(await edge.getAttribute('d')).toMatch(/C.*C/);

  // The light edge is visible: brighter than the obsidian panel beneath it.
  const box = (await head.boundingBox())!;
  const shoulder = await page.evaluate(() => {
    const line = document.querySelector('.ec-head .ec-l-line') as SVGPathElement;
    const svg = line.ownerSVGElement!;
    const vb = svg.viewBox.baseVal;
    const r = svg.getBoundingClientRect();
    // the eclipse point: where the titanium sweep crosses the edge (x ≈ 236 of 400)
    const len = line.getTotalLength();
    let p = line.getPointAtLength(0);
    for (let i = 0; i <= 200; i++) {
      const q = line.getPointAtLength((len * i) / 200);
      if (Math.abs(q.x - 236) < Math.abs(p.x - 236)) p = q;
    }
    return { x: r.left + (p.x / vb.width) * r.width, y: r.top + (p.y / vb.height) * r.height };
  });
  const [light, panel] = await samplePixels(page, head, [
    [(shoulder.x - box.x) / box.width, (shoulder.y - box.y) / box.height],
    [0.4, 0.97],
  ]);
  expect(luminance(light)).toBeGreaterThan(luminance(panel) + 40);

  if (isMobile) {
    const nav = page.locator('.tabbar');
    await expect(nav.locator('.ec-navedge .ec-l-line')).toHaveCount(1);
    await expect(nav).toHaveAttribute('style', /--i:\s*0/);
    await nav.getByRole('button', { name: /Räume/ }).click();
    await expect(nav).toHaveAttribute('style', /--i:\s*1/);
  }
});

test('quick filter moves the champagne plate', async ({ page }) => {
  const seg = page.getByRole('radiogroup', { name: 'Schnellfilter nach Interesse' });
  await expect(seg.locator('.ec-seg__plate')).toHaveCount(1);
  await expect(seg).toHaveAttribute('style', /--i:\s*0/);
  await seg.getByRole('radio', { name: 'Freunde' }).click();
  await expect(seg.getByRole('radio', { name: 'Freunde' })).toHaveAttribute('aria-checked', 'true');
  await expect(seg).toHaveAttribute('style', /--i:\s*1/);
  await seg.getByRole('radio', { name: 'Alle' }).click();
  await expect(seg).toHaveAttribute('style', /--i:\s*0/);
});

test('composer stays reachable above the navigation', async ({ page, isMobile }) => {
  const field = page.locator('.composer').first();
  const box = (await field.boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(box.y + box.height).toBeLessThanOrEqual(vh);
  if (isMobile) {
    const nav = (await page.locator('.tabbar').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(nav.y + 1);
  }
});

test('effect levels: Eco, Signature and Ultra switch the light layers', async ({ page }) => {
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-fx', 'signature');
  await page.goto('./#/profile');
  const levels = page.getByRole('radiogroup', { name: 'Effektstufe' });
  await levels.getByRole('radio', { name: 'Eco' }).click();
  await expect(root).toHaveAttribute('data-fx', 'eco');
  await page.goto('./#/global');
  // Eco hides the diffuse bloom; the precise light line stays.
  const bloom = page.locator('.ec-head .ec-l-bloom').first();
  expect(Number(await bloom.evaluate((el) => getComputedStyle(el).opacity))).toBe(0);
  await expect(page.locator('.ec-head .ec-l-line').first()).toBeVisible();
  await page.goto('./#/profile');
  await levels.getByRole('radio', { name: 'Ultra' }).click();
  await expect(root).toHaveAttribute('data-fx', 'ultra');
  // persisted across reload
  await page.reload();
  await expect(root).toHaveAttribute('data-fx', 'ultra');
});

test('navigation returns after leaving a focused composer', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the tab bar only exists on phones');
  await composer(page).click();
  await expect(page.locator('.tabbar')).toBeHidden();
  await page.goto('./#/rooms');
  await expect(page.locator('.tabbar')).toBeVisible();
});
