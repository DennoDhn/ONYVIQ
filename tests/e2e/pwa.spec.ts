import { cpSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { nextRelease } from '../live/release';

/** The installed app: starts without a network, and offers a new version instead of switching by itself. */
test.use({ serviceWorkers: 'allow' });
test.skip(({ isMobile }) => !isMobile, 'same behaviour on desktop');

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let dir: string;
let server: Server;
let url: string;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'onyviq-pwa-'));
  cpSync('dist', dir, { recursive: true });
  server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://x').pathname;
    const file = join(dir, path === '/' ? 'index.html' : path);
    try {
      if (!statSync(file).isFile()) throw new Error();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(readFileSync(file));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => {
  server.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('starts offline and offers a new version without losing the draft', async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /^Amaro\b/ }).first().click();
  await expect(page.locator('.composer__input').first()).toBeVisible();
  await page.context().setOffline(false);

  await page.locator('.composer__input').first().fill('angefangener Satz');
  const next = nextRelease(dir);
  rmSync(dir, { recursive: true });
  cpSync(next.dir, dir, { recursive: true });
  next.remove();
  await page.evaluate(async () => void (await navigator.serviceWorker.getRegistration())!.update());
  const bar = page.locator('.update-bar');
  await expect(bar).toBeVisible();
  // Whole on the smallest phone too.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 568 });
  for (const part of [bar, bar.getByRole('button')]) {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await page.setViewportSize(size);
  await expect(page.locator('.composer__input').first()).toHaveValue('angefangener Satz');
  await Promise.all([page.waitForEvent('load'), bar.getByRole('button', { name: /aktualisieren|laden/i }).click()]);
  await expect(page.locator('.composer__input').first()).toHaveValue('angefangener Satz');
  await expect(bar).toHaveCount(0);
});
