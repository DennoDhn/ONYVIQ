import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { PASSWORD, actions, cli, code, newPerson, person, row, send, uniqueNick } from './helpers';

test('registration needs a valid invitation and refuses minors without storing anything', async ({ browser }) => {
  const page = await newPerson(browser);
  await page.goto('./');
  await expect(page.getByText('Geschlossene Alpha')).toBeVisible();
  await page.getByRole('button', { name: 'Mit Einladung registrieren' }).click();
  await page.getByLabel('Einladungscode').fill('FALSCH-FALSCH');
  await page.getByLabel('Nickname').fill('Hallig');
  await page.getByLabel('E-Mail-Adresse').fill('hallig@example.org');
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByLabel('Geburtsdatum').fill('1990-05-04');
  await page.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
  await page.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.locator('.hint.is-error, .form-error').first()).toBeVisible();

  const posts: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && posts.push(r.url()));
  await page.getByLabel('Geburtsdatum').fill(`${new Date().getFullYear() - 16}-01-01`);
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Registrierung nicht möglich' })).toBeVisible();
  expect(posts).toEqual([]);
});

test('sign out, sign in, wrong password, end another session, change password', async ({ browser }) => {
  const nick = uniqueNick('Iltis');
  const one = await person(browser, nick);
  const two = await newPerson(browser);
  await two.goto('./');
  await two.getByRole('button', { name: 'Anmelden' }).click();
  await two.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await two.getByLabel('Passwort').fill('falsch-falsch-falsch');
  await two.getByRole('button', { name: 'Anmelden' }).click();
  await expect(two.locator('.form-error')).toBeVisible();
  await two.getByLabel('Passwort').fill(PASSWORD);
  await two.getByRole('button', { name: 'Anmelden' }).click();
  await expect(two.locator('.composer__input').first()).toBeVisible();

  await one.goto('./#/profile');
  await one.getByRole('button', { name: 'Angemeldete Geräte' }).click();
  await one.getByRole('dialog').getByRole('button', { name: 'Abmelden' }).click();
  await expect(two.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await one.getByRole('dialog').getByRole('button', { name: /Schließen/ }).click();

  await one.getByRole('button', { name: 'Passwort ändern' }).click();
  await one.getByLabel('Aktuelles Passwort').fill(PASSWORD);
  await one.getByLabel('Neues Passwort').fill('lampe-ufer-garten');
  await one.getByRole('button', { name: 'Speichern' }).click();
  await expect(one.getByText('Passwort geändert')).toBeVisible();

  // No drafts or lists stay behind for the next person on this device.
  await one.goto('./#/global');
  await one.locator('.composer__input').first().fill('geheimer Entwurf');
  await one.goto('./#/profile');
  await one.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await expect(one.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(await one.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain('geheimer Entwurf');
});

test('the owner sets up the second factor; a report leads to a suspension that really locks out, and an appeal', async ({ browser }) => {
  test.setTimeout(120_000);
  const owner = await newPerson(browser, { width: 1280, height: 900 });
  cli(['create-owner', '--email', 'owner@example.org', '--nick', 'Leuchtfeuer'], `${PASSWORD}\n`);
  await owner.goto('./');
  await owner.getByRole('button', { name: 'Anmelden' }).click();
  await owner.getByLabel('E-Mail-Adresse').fill('owner@example.org');
  await owner.getByLabel('Passwort').fill(PASSWORD);
  await owner.getByRole('button', { name: 'Anmelden' }).click();
  await owner.getByRole('button', { name: 'Überspringen' }).click();
  await expect(owner.locator('.composer__input').first()).toBeVisible();

  // Without a second factor the role has no rights.
  await owner.goto('./#/council');
  await expect(owner.locator('.case-list, .council-tabs')).toHaveCount(0);
  await owner.getByRole('button', { name: 'Einrichtung starten' }).click();
  await owner.getByLabel('Passwort').fill(PASSWORD);
  await owner.getByRole('button', { name: 'Weiter', exact: true }).click();
  const secret = (await owner.locator('.secret').innerText()).replace(/\s/g, '');
  await owner.getByLabel(/Sechsstelliger Code/).fill(code(secret));
  await owner.getByRole('button', { name: 'Einschalten' }).click();
  await expect(owner.locator('.codes li')).toHaveCount(8);
  for (const width of [320, 375, 393, 430]) {
    await owner.setViewportSize({ width, height: 780 });
    const fits = await owner.locator('.codes').evaluate((list) => {
      const dialog = list.closest('[role=dialog]')!;
      const box = dialog.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && list.scrollWidth <= list.clientWidth;
    });
    expect(fits).toBe(true);
  }
  await owner.getByRole('button', { name: /gesichert/ }).click();

  const [an, bn] = [uniqueNick('Kiesel'), uniqueNick('Lotse')];
  const a = await person(browser, an);
  const b = await person(browser, bn);
  await send(b, `Unfreundlicher Satz von ${bn}`);
  await actions(a, `Unfreundlicher Satz von ${bn}`);
  await a.getByRole('button', { name: 'Melden' }).click();
  await a.getByRole('dialog').getByRole('radio').first().click();
  await a.getByRole('button', { name: /Meldung senden|Melden/ }).last().click();
  await expect(a.getByText(/Meldung/).first()).toBeVisible();

  await owner.goto('./#/council/cases');
  await owner.locator('.case-row').filter({ hasText: bn }).click();
  const excerpt = owner.locator('.case-context');
  await excerpt.evaluate(el => { el.textContent = 'https://example.org/' + 'a'.repeat(240); });
  expect(await excerpt.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await owner.getByRole('button', { name: 'Übernehmen' }).click();
  await owner.getByRole('button', { name: 'Prüfung beginnen' }).click();
  await owner.getByRole('button', { name: /sperr/i }).first().click();
  await owner.locator('textarea').fill('Wiederholte Beleidigungen im Global Chat');
  await owner.getByLabel(/Gemeldete Nachricht zusätzlich/).check();
  await owner.getByRole('button', { name: /und abschließen/ }).last().click();

  await expect(b.getByRole('heading', { name: 'Dein Konto ist gesperrt' })).toBeVisible();
  await expect(b.getByText('Wiederholte Beleidigungen im Global Chat')).toBeVisible();
  await expect(a.locator('.mlist').getByText(`Unfreundlicher Satz von ${bn}`)).toHaveCount(0);
  await b.getByRole('button', { name: 'Widerspruch einlegen' }).click();
  await b.locator('textarea').fill('Das war ein Missverständnis unter Freunden.');
  await b.getByRole('button', { name: 'Widerspruch senden' }).click();
  await expect(b.getByText(/wird von einer anderen Person geprüft/)).toBeVisible();

  // The own decision cannot be reviewed by the same person.
  await owner.goto('./#/council/appeals');
  await expect(owner.getByText(/Den Widerspruch prüft eine andere Person/)).toBeVisible();
  for (const tab of ['cases', 'accounts', 'appeals', 'access', 'rooms', 'areas', 'events', 'invites', 'ops', 'audit', 'rights']) {
    await owner.goto(`./#/council/${tab}`);
    await owner.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page: owner }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
    expect(violations.map((v) => `${tab}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  }
  await owner.goto('./#/council/audit');
  await expect(owner.getByRole('table')).toContainText('Leuchtfeuer');
});

test('the live app is accessible before and after signing in, and shows no demo content', async ({ browser }) => {
  const page = await newPerson(browser);
  const check = async (where: string) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
    expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    await expect(page.locator('body')).not.toContainText(/demo|simulier|fiktiv/i);
  };
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await check('start');
  await page.getByRole('button', { name: 'Mit Einladung registrieren' }).click();
  await check('register');
  const nick = uniqueNick('Moor');
  const p = await person(browser, nick);
  await send(p, `Guten Tag von ${nick}`);
  await expect(row(p, `Guten Tag von ${nick}`)).toBeVisible();
  for (const path of ['global', 'rooms', 'private', 'notices', 'profile', 'profile/zugang', 'safe-zone']) {
    await p.goto(`./#/${path}`);
    await p.waitForTimeout(500);
    const { violations } = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
    expect(violations.map((v) => `${path}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    await expect(p.locator('body')).not.toContainText(/demo|simulier|fiktiv/i);
  }
});
