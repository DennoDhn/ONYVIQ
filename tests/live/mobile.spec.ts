import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { PASSWORD, code, liveEnv, newInvite, register, row, send, uniqueNick } from './helpers';
import { SIZES, pushStart, sideways, watchSideways } from './sideways';

/** Phones: nothing can be pushed sideways, nothing stands outside the screen, no field makes iOS zoom. */
test.use({ viewport: { width: 414, height: 896 }, hasTouch: true });
// Everyone from an address of their own: the server limits how often one may ask.
test.beforeEach(({ page }) => page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${[...randomBytes(3)].join('.')}` }));
const THEMES = ['obsidian', 'saphir', 'platin'] as const;
const wear = (page: Page, theme: string, fontScale = 1) => page.addInitScript((p) => localStorage.setItem('onyviq.prefs', JSON.stringify(p)), { theme, fontScale });

async function fits(page: Page, where: string, sizes = SIZES) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => sideways(page), { message: `${where} ${width} × ${height}` }).toEqual([]);
  }
  await page.setViewportSize({ width: 414, height: 896 });
}

test('entry, login and signup fit in every size and theme, at every moment', async ({ page }) => {
  test.setTimeout(120_000);
  const seen = await watchSideways(page);
  for (const theme of THEMES) {
    await wear(page, theme);
    for (const view of ['welcome', 'welcome/login', 'welcome/register']) {
      await page.goto('about:blank');
      await page.goto(`./#/${view}`);
      await expect(page.locator('.legal a')).toHaveCount(3);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await pushStart(page)).toBe(0);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await pushStart(page)).toBe(0);
      await fits(page, `${theme} ${view}`);
      expect(await pushStart(page)).toBe(0);
      expect(await seen()).toEqual([]);
    }
  }
});

test('nothing decorative counts towards the size of the start page', async ({ page }) => {
  const seen = await watchSideways(page);
  await page.goto('./');
  await expect(page.locator('.welcome__arc .ec-mat i')).toHaveCount(1);
  expect(await seen()).toEqual([]);
  // The mistake of 0.8.1, put back on purpose: both measurements have to see it.
  await page.addStyleTag({ content: '.welcome__arc, .welcome__arc > .ec-mat { overflow: visible !important }' });
  expect(await pushStart(page)).toBeGreaterThan(100);
  expect((await sideways(page)).join()).toContain('div.welcome');
  await expect.poll(async () => (await seen()).join()).toContain('welcome');
});

test('steps of the entry have addresses, the drafts of the legal texts open', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Mit Einladung registrieren' }).click();
  await expect(page.locator('.check a')).toHaveAttribute('href', '/entwurf-nutzungsbedingungen.html');
  await page.goBack();
  await expect(page.locator('.welcome__brand')).toBeVisible();
  await expect(page.locator('.app-version')).toContainText(/Version \d+\.\d+\.\d+/);
  for (const doc of ['impressum', 'datenschutz', 'nutzungsbedingungen']) {
    await page.goto(`./entwurf-${doc}.html`);
    await expect(page.getByText('Interner Entwurf')).toBeVisible();
    await fits(page, doc);
  }
});

for (const [i, theme] of THEMES.entries())
  test(`every screen fits: ${theme}`, async ({ page }) => {
    test.setTimeout(240_000);
    // The second theme is tried with large type, too.
    await wear(page, theme, i === 1 ? 1.3 : 1);
    const seen = await watchSideways(page);
    await register(page, uniqueNick('Breite'));
    const long = `Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichenverordnung${i}`;
    await send(page, `${long} https://example.org/ein/sehr/langer/pfad/der/nicht/umbricht/und/immer/weiter/geht?mit=parametern&und=noch&mehr=davon`);
    await expect(row(page, long)).toBeVisible();
    await fits(page, 'global');
    const screens: [string, string][] = [
      ['rooms', '.world-card, .world'],
      ['private', '.split-list'],
      ['notices', 'h1:has-text("Mitteilungen")'],
      ['profile', '.app-version'],
      ['gibtsnicht', 'h1:has-text("Seite nicht gefunden")'],
    ];
    for (const [path, sign] of screens) {
      await page.goto(`./#/${path}`);
      await expect(page.locator(sign).first()).toBeVisible();
      await fits(page, path);
    }
    // Dialogs, held upright, small, and sideways.
    await page.goto('./#/profile');
    for (const name of ['Nickname ändern', 'So sehen dich andere', 'Passwort ändern', 'Passkeys', 'Zweiter Faktor: aus', 'Angemeldete Geräte', 'Konto löschen']) {
      await page.getByRole('button', { name }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await fits(page, name, [[414, 896], [320, 568], [896, 414]]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    expect(await seen()).toEqual([]);
  });

test('second factor and Council fit, set up with an authenticator app', async ({ page }) => {
  test.setTimeout(240_000);
  const nick = uniqueNick('Rat');
  await register(page, nick);
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  const { rows } = await db.query('update users set role_checked_at = now() where email_key = $1 returning id', [`${nick.toLowerCase()}@example.org`]);
  await db.query("insert into role_grants (user_id, role) values ($1, 'administrator')", [rows[0].id]);
  await db.end();
  await page.reload();
  // Without the second factor the Council says so and leads there.
  await page.goto('./#/council');
  await expect(page.getByRole('button', { name: 'Einrichtung starten' })).toBeVisible();
  await fits(page, 'council locked');
  const origin = new URL(page.url()).origin;
  const { secret } = (await (await page.request.post('/api/2fa/start', { data: { password: PASSWORD }, headers: { origin } })).json()) as { secret: string };
  expect((await page.request.post('/api/2fa/enable', { data: { code: code(secret) }, headers: { origin } })).ok()).toBe(true);
  await page.reload();
  const picker = page.locator('.council-picker');
  await expect(picker).toBeVisible();
  const tabs = await picker.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
  expect(tabs.length).toBeGreaterThan(5);
  for (const tab of tabs) {
    await page.goto(`./#/council/${tab}`);
    await expect(picker).toHaveValue(tab);
    await page.waitForTimeout(400);
    await fits(page, `council/${tab}`);
  }
});

test('turning the phone and typing keep the conversation in place', async ({ page, browserName }) => {
  const seen = await watchSideways(page);
  await page.goto(`./#/join/${newInvite()}`);
  await expect(page.getByLabel('Nickname')).toBeVisible();
  await register(page, uniqueNick('Dreh'));
  const input = page.locator('.composer__input').first();
  await input.fill('halber Satz');
  for (let i = 0; i < 3; i++) {
    await page.setViewportSize({ width: 896, height: 414 });
    await expect(input).toHaveValue('halber Satz');
    await expect(input).toBeInViewport();
    await page.setViewportSize({ width: 414, height: 896 });
    await expect(input).toBeInViewport();
  }
  // The keyboard takes the lower half, as on Android; Safari on iOS moves the visible part instead (app/viewport.ts).
  await input.click();
  await page.setViewportSize({ width: 414, height: 520 });
  await expect(input).toBeInViewport({ ratio: 1 });
  if (browserName !== 'firefox') expect(await page.evaluate(() => visualViewport!.scale)).toBeCloseTo(1, 1);
  expect(await sideways(page)).toEqual([]);
  expect(await seen()).toEqual([]);
});
