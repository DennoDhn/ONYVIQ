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

test('send blade is a curved champagne-metal form, not a rectangle or circle (Obsidian)', async ({ page }) => {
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
  await seg.getByRole('radio', { name: 'Freundschaft' }).click();
  await expect(seg.getByRole('radio', { name: 'Freundschaft' })).toHaveAttribute('aria-checked', 'true');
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

test('effect levels: Ruhig and Lebendig; Ruhig keeps the materials, drops the motion', async ({ page }) => {
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-fx', /^(calm|vivid)$/);
  await page.goto('./#/profile');
  const levels = page.getByRole('radiogroup', { name: 'Effektstufe' });
  await levels.getByRole('radio', { name: 'Lebendig' }).click();
  await expect(root).toHaveAttribute('data-fx', 'vivid');
  await levels.getByRole('radio', { name: 'Ruhig' }).click();
  await expect(root).toHaveAttribute('data-fx', 'calm');
  await page.goto('./#/global');
  // The precise light line and the horizon light stay (no quality loss) ...
  await expect(page.locator('.ec-head .ec-l-line').first()).toBeVisible();
  const horizon = page.locator('.ec-head .ov-horizon').first();
  expect(Number(await horizon.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.3);
  // ... but nothing drifts.
  expect(await horizon.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  // persisted across reload
  await page.reload();
  await expect(root).toHaveAttribute('data-fx', 'calm');
});

test('three themes are materially distinct: header, send blade and logo facets', async ({ page }) => {
  const send = page.getByRole('button', { name: 'Senden' });
  const bodies: RGBA[] = [];
  for (const theme of ['Obsidian', 'Saphir', 'Platin']) {
    await page.goto('./#/profile');
    await page.getByRole('radio', { name: new RegExp(`^${theme}`) }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    await page.goto('./#/global');
    await composer(page).fill('Materialprobe');
    await expect(send).toHaveClass(/is-ready/);
    const [body] = await samplePixels(page, send, [[0.76, 0.5]]);
    bodies.push(body);
    // the public wordmark is ONYVIQ only – no internal edition name
    await expect(page.locator('.ec-word')).toHaveText(/^\s*ONYVIQ\s*$/);
  }
  const dist = (a: RGBA, b: RGBA) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  expect(dist(bodies[0]!, bodies[1]!)).toBeGreaterThan(20);
  expect(dist(bodies[0]!, bodies[2]!)).toBeGreaterThan(20);
  expect(dist(bodies[1]!, bodies[2]!)).toBeGreaterThan(20);
  // Obsidian is warm champagne, Saphir is cool platinum.
  expect(bodies[0]![0] - bodies[0]![2]).toBeGreaterThan(8);
  expect(bodies[1]![2]).toBeGreaterThanOrEqual(bodies[1]![0] - 2);
});

test('Signal is prepared but hidden; navigation is Global · Räume · Privat · Profil', async ({ page, isMobile }) => {
  const nav = isMobile ? page.locator('.tabbar') : page.locator('.rail');
  await expect(nav.getByRole('button', { name: /Signal/ })).toHaveCount(0);
  for (const label of ['Global', 'Räume', 'Privat', 'Profil']) await expect(nav.getByRole('button', { name: new RegExp(label) }).first()).toBeVisible();
  for (const path of ['signal', 'safe-zone', 'unbekannt']) {
    await page.goto('./#/' + path);
    await expect(page.getByRole('heading', { name: path === 'unbekannt' ? 'Seite nicht gefunden' : 'Dieser Bereich ist deaktiviert' })).toBeVisible();
    await expect(page.locator('.composer__input')).toHaveCount(0);
    await page.getByRole('link', { name: 'Zum Global Chat' }).click();
    await expect(page.locator('.composer__input').first()).toBeVisible();
  }
});

test('navigation returns after leaving a focused composer', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the tab bar only exists on phones');
  await composer(page).click();
  await expect(page.locator('.tabbar')).toBeHidden();
  await page.goto('./#/rooms');
  await expect(page.locator('.tabbar')).toBeVisible();
});
