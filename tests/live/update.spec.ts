import { existsSync, readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { register, test, uniqueNick } from './helpers';
import { Site, nextRelease } from './release';

/**
 * The way of a browser that already has an earlier version: stored files, a registered service worker, open pages.
 * Every other browser test starts empty and cannot see what such a browser shows (BUG-001 in 0.8.2).
 * Earlier versions: node scripts/old-web.mjs out/web 0.8.1=d6ee1e0 0.8.2=cfa1a6a 0.8.3=8d0810a 0.9.0=0bfc0ad 0.10.0=06c4225
 */
test.use({ serviceWorkers: 'allow', viewport: { width: 414, height: 896 } });
const NEW = 'dist-live';
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const old = (v: string) => `out/web/${v}`;
if (process.env.CI) for (const v of ['0.8.1', '0.8.2', '0.8.3', '0.9.0', '0.10.0']) if (!existsSync(old(v))) throw new Error(`${old(v)} fehlt`);

let site: Site;
test.beforeEach(async () => {
  site = await Site.start(NEW);
});
test.afterEach(() => site.stop());

const css = (page: Page) => page.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel=stylesheet]')!.href.split('/').pop());
/** How far a finger can push the start page sideways. */
const push = (page: Page) =>
  page.locator('.welcome').evaluate((el) => {
    el.scrollLeft = 9999;
    const x = el.scrollLeft;
    el.scrollLeft = 0;
    return x;
  });
const controlled = (page: Page) => expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
const stores = (page: Page) => page.evaluate(() => caches.keys());
async function installOld(page: Page, version: string) {
  site.use(old(version));
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await controlled(page);
  await expect(page.locator('.welcome__brand')).toBeVisible();
}
/** The new service worker has finished and is the active one. */
const taken = (page: Page) =>
  expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            const r = await navigator.serviceWorker.getRegistration();
            // WebKit keeps saying "activating" to a page that was loaded in that moment, although it is done.
            return !!r && !r.installing && !r.waiting && !!r.active && (await caches.keys()).some((k) => k.startsWith('onyviq-shell-v3-'));
          })
          // The page is just being loaded again.
          .catch(() => false),
      { timeout: 20_000 },
    )
    .toBe(true);

for (const version of ['0.8.1', '0.8.2', '0.8.3', '0.9.0', '0.10.0'])
  test(`from ${version}: opening the app again is enough, on the start page too`, async ({ page, context }) => {
    test.skip(!existsSync(old(version)), 'earlier version not built');
    await installOld(page, version);
    const before = await css(page);
    if (version === '0.8.1') expect(await push(page)).toBeGreaterThan(100);
    let loads = 0;
    page.on('load', () => loads++);
    site.use(NEW);
    // First time: the old service worker decides and shows the stored page. The new one arrives meanwhile.
    await page.reload();
    await taken(page);
    await page.waitForTimeout(2500);
    // Pages up to 0.8.2 may load themselves again when the new one takes over. Never more than once.
    expect(loads).toBeLessThanOrEqual(2);
    // Whichever version stands there now, it finds its files although the server has only the new ones.
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByLabel('Passwort')).toBeVisible();

    const again = await context.newPage();
    await page.close();
    await again.goto(site.url);
    await expect(again.locator('.app-version')).toContainText('Version ' + pkg.version);
    expect(await css(again)).not.toBe(before);
    expect(await push(again)).toBe(0);
    await expect(again.locator('.update-bar')).toHaveCount(0);
    await expect.poll(async () => (await stores(again)).length, { timeout: 15_000 }).toBe(1);
  });

test('from 0.8.1 with 0.8.2 still waiting behind it: the state phones were left in', async ({ page, context }) => {
  test.skip(!existsSync(old('0.8.1')) || !existsSync(old('0.8.2')), 'earlier version not built');
  await installOld(page, '0.8.1');
  site.use(old('0.8.2'));
  await page.reload();
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting), { timeout: 20_000 }).toBe(true);
  // What was reported: the server has the correction, the phone shows the fault, however often it loads.
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(page.locator('.welcome__brand')).toBeVisible();
    expect(await push(page)).toBeGreaterThan(100);
    await expect(page.locator('.update-bar')).toHaveCount(0);
  }
  site.use(NEW);
  await page.reload();
  await taken(page);
  const again = await context.newPage();
  await page.close();
  await again.goto(site.url);
  await expect(again.locator('.app-version')).toContainText('Version ' + pkg.version);
  expect(await push(again)).toBe(0);
});

for (const version of ['0.8.2', '0.8.3', '0.9.0', '0.10.0'])
test(`from ${version} with an open chat: draft and session stay`, async ({ page }) => {
  test.skip(!existsSync(old(version)), 'earlier version not built');
  await installOld(page, version);
  await register(page, uniqueNick('Update'), {}, site.url);
  await page.locator('.composer__input').first().fill('angefangener Satz');
  site.use(NEW);
  await page.evaluate(async () => void (await navigator.serviceWorker.getRegistration())!.update());
  await taken(page);
  // Nothing moved under the person who is writing, and screens not loaded so far still open.
  await expect(page.locator('.composer__input').first()).toHaveValue('angefangener Satz');
  await page.waitForTimeout(1500);
  await page.goto(`${site.url}#/notices`);
  await expect(page.getByRole('heading', { name: 'Mitteilungen' })).toBeVisible();
  await page.goto(`${site.url}#/global`);
  await page.reload();
  await expect(page.locator('.composer__input').first()).toHaveValue('angefangener Satz');
  await page.goto(`${site.url}#/profile`);
  await expect(page.locator('.app-version')).toContainText('Version ' + pkg.version);
});

test('from this version on: an open page offers the next one once and loads it on a tap', async ({ page, context }) => {
  const next = nextRelease(NEW);
  try {
    await page.goto(site.url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await controlled(page);
    let loads = 0;
    page.on('load', () => loads++);
    const second = await context.newPage();
    await second.goto(site.url);
    await expect(second.locator('.welcome__brand')).toBeVisible();

    site.use(next.dir);
    await page.evaluate(async () => void (await navigator.serviceWorker.getRegistration())!.update());
    for (const p of [page, second]) await expect(p.locator('.update-bar')).toBeVisible({ timeout: 20_000 });
    expect(loads).toBe(0);
    // The page of the version before still finds its files.
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByLabel('Passwort')).toBeVisible();

    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Aktualisieren' }).click()]);
    await expect(page.locator('.update-bar')).toHaveCount(0);
    expect(await page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type=module][src]')!.src)).toContain('Next.js');
    expect(await push(page)).toBe(0);
    await page.waitForTimeout(6000);
    expect(loads).toBe(1);
    await expect(page.locator('.update-bar')).toHaveCount(0);
    // The second page still runs the version before, so its files stay. After it has gone they are removed.
    expect(await stores(page)).toHaveLength(2);
    await second.close();
    await page.reload();
    await expect.poll(async () => (await stores(page)).length, { timeout: 15_000 }).toBe(1);
  } finally {
    next.remove();
  }
});

test('a newer page never waits for the service worker, and a slow or missing network shows the stored one', async ({ page, context }) => {
  const next = nextRelease(NEW);
  try {
    await page.goto(site.url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await controlled(page);
    const script = () => page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type=module][src]')!.src);
    site.delay = 9000;
    const at = Date.now();
    await page.reload();
    await expect(page.locator('.welcome__brand')).toBeVisible();
    expect(Date.now() - at).toBeLessThan(8000);
    site.delay = 0;
    await context.setOffline(true);
    await page.reload().catch(() => {});
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await context.setOffline(false);
    site.use(next.dir);
    await page.reload();
    expect(await script()).toContain('Next.js');
    await expect(page.locator('.update-bar')).toHaveCount(0);
  } finally {
    next.remove();
  }
});

test('app and server of different versions: one offer, no repeated reloads', async ({ page }) => {
  site.version = '99.0.0';
  await page.goto(site.url);
  await expect(page.locator('.update-bar')).toBeVisible();
  // A tap while the page is still being put together may miss.
  await expect(page.locator('.legal a')).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  let loads = 0;
  page.on('load', () => loads++);
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Aktualisieren' }).click()]);
  await expect(page.locator('.welcome__brand')).toBeVisible();
  await page.waitForTimeout(3000);
  // The server still has nothing newer: no second offer for the same difference.
  await expect(page.locator('.update-bar')).toHaveCount(0);
  expect(loads).toBe(1);
});

test('rollback to 0.8.2 reaches the browser as well', async ({ page }) => {
  test.skip(!existsSync(old('0.8.2')), 'earlier version not built');
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await controlled(page);
  const now = await css(page);
  site.use(old('0.8.2'));
  await page.reload();
  await expect(page.locator('.welcome__brand')).toBeVisible();
  expect(await css(page)).not.toBe(now);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('.welcome__brand')).toBeVisible();
  expect(await css(page)).not.toBe(now);
  // And forward again.
  site.use(NEW);
  await page.reload();
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.locator('.app-version')).toContainText('Version ' + pkg.version);
});
