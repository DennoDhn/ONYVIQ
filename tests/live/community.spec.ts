import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { addPasskey, liveEnv, mailTo, newPerson, PASSWORD, person, register, row, send, team, test, uniqueNick, virtualDevice } from './helpers';

const clean = async (page: Page, where: string) => {
  await page.waitForTimeout(350);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
};

test('invitation link, first steps once, and a bad link says so at once', async ({ browser }) => {
  const page = await newPerson(browser);
  await page.goto('./#/join/NICHT-GUELTIG');
  await expect(page.getByText(/Dieser Code gilt nicht/)).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();

  const nick = uniqueNick('Fink');
  await register(page, nick, { welcome: true });
  await clean(page, 'welcome');
  await page.getByRole('radio', { name: 'SAPHIR' }).or(page.getByRole('button', { name: 'SAPHIR' })).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'saphir');
  for (const step of ['Interessen', 'Passende Räume', 'Privatsphäre', 'Als App']) {
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page.getByRole('dialog', { name: step })).toBeVisible();
    await clean(page, step);
  }
  await page.getByRole('button', { name: 'Zum Chat' }).click();
  await page.reload();
  await expect(page.locator('.composer__input').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'saphir');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('passkey: set up, sign in without password, remove, password as the way back', async ({ browser }) => {
  const page = await newPerson(browser);
  const device = await virtualDevice(page);
  const nick = uniqueNick('Dachs');
  await register(page, nick);
  await addPasskey(page, 'Mein Handy');
  expect(await device.keys()).toHaveLength(1);
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('button', { name: 'Mit Passkey' }).click();
  await expect(page.locator('.composer__input').first()).toBeVisible();

  await page.goto('./#/profile');
  await page.getByRole('button', { name: 'Passkeys' }).click();
  await clean(page, 'passkeys');
  await page.getByRole('button', { name: 'Entfernen' }).click();
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByText('Noch kein Passkey eingerichtet.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('button', { name: 'Mit Passkey' }).click();
  await expect(page.locator('.form-error')).toBeVisible();
  await page.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Eingabe anzeigen' }).click();
  await expect(page.getByLabel('Passwort')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.locator('.composer__input').first()).toBeVisible();
});

test('a mention waits in the notices and leads to the message', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Kauz'), uniqueNick('Luchs')];
  const [a, b] = [await person(browser, an), await person(browser, bn)];
  await b.goto('./#/rooms');
  await expect(b.getByRole('heading', { name: 'Räume', exact: true })).toBeVisible();
  const text = `Hallo @${bn}, magst du mitreden?`;
  await send(a, text);
  await expect(b.getByText('Jemand hat dich erwähnt')).toBeVisible();
  await b.goto('./#/notices');
  const entry = b.locator('.notice').filter({ hasText: 'magst du mitreden' });
  await expect(entry).toContainText(`${an} hat dich erwähnt`);
  await clean(b, 'notices');
  await entry.click();
  await expect(b).toHaveURL(/#\/global/);
  await expect(row(b, 'magst du mitreden')).toBeVisible();
  await expect(b.getByRole('button', { name: 'Mitteilungen', exact: true })).toBeVisible();
});

test('the administration does the daily work without a console', async ({ browser }) => {
  test.setTimeout(120_000);
  const boss = uniqueNick('Kapitaen');
  const { page: o } = await team(browser, boss, 'administrator');
  const nick = uniqueNick('Otter');
  const m = await person(browser, nick);
  const [game, evening] = [uniqueNick('Brettspiele '), uniqueNick('Würfelabend ')];

  // Room: create, change, announce an event in it.
  await o.goto('./#/council/rooms');
  await o.getByRole('button', { name: 'Raum anlegen' }).click();
  await o.getByLabel('Name').fill(game);
  await o.getByLabel('Beschreibung').fill('Für alle, die gern würfeln.');
  await o.getByRole('dialog').getByRole('combobox', { name: /^Thema/ }).selectOption({ index: 1 });
  await o.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(o.getByText('Raum angelegt')).toBeVisible();
  const line = o.locator('.blocklist li').filter({ hasText: game });
  await line.getByRole('button', { name: 'Verwalten' }).click();
  await o.getByLabel('Höchstlänge einer Nachricht').selectOption('1500');
  await o.getByLabel('Position in der Liste').fill('3');
  await o.getByLabel(/Begründung/).fill('Neue Ordnung der Räume');
  await o.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(o.getByText('Raum aktualisiert')).toBeVisible();
  await expect(o.getByRole('dialog')).toHaveCount(0);

  await o.goto('./#/council/events');
  await o.getByLabel('Titel').fill(evening);
  await o.getByRole('combobox', { name: 'Raum' }).selectOption({ label: game });
  const start = new Date(Date.now() + 30 * 60_000);
  await o.getByLabel('Beginn').fill(new Date(start.getTime() - start.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await o.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(o.locator('.entries')).toContainText(evening);

  // The member sees it without reloading, opens the room and sets a reminder.
  await m.goto('./#/rooms');
  await expect(m.locator('.room-item').filter({ hasText: game })).toContainText(evening, { timeout: 15_000 });
  await m.goto('./#/global');
  await m.getByRole('button', { name: 'Mehr' }).click();
  await m.getByRole('button', { name: /Pulse/ }).click();
  await m.getByRole('button', { name: 'Erinnern' }).first().click();
  await expect(m.getByRole('button', { name: 'Erinnerung aktiv' }).first()).toBeVisible();
  await m.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  await m.locator('.room-item, body').first().waitFor();

  // Accounts: find, thank, link for a forgotten password.
  // The answer to the first, unfiltered request arrives after the person was opened: the window must stay.
  let late = false;
  await o.route(/council\/accounts\?q=&filter=all/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ json: { accounts: [], people: [], more: false } });
    late = true;
  });
  await o.goto('./#/council/accounts');
  await o.waitForRequest(/council\/accounts\?q=&filter=all/);
  await o.getByLabel('Konten durchsuchen').fill(nick);
  await o.locator('.case-row').filter({ hasText: nick }).click();
  await expect.poll(() => late).toBe(true);
  await o.waitForTimeout(300);
  await expect(o.getByRole('dialog', { name: nick })).toBeVisible();
  await o.unroute(/council\/accounts\?q=&filter=all/);
  await clean(o, 'account');
  await o.getByRole('button', { name: 'Beitrag würdigen' }).click();
  await o.getByLabel(/Begründung/).fill('Hat drei Neuen geholfen');
  await o.getByRole('button', { name: 'Danken' }).click();
  await expect(o.getByText('Gespeichert')).toBeVisible();
  // Lifting the last measure takes the person off the filtered list, but not the open window away.
  await o.getByRole('button', { name: 'Schreibpause' }).click();
  await o.getByLabel(/Begründung/).fill('Kurze Pause');
  await o.getByRole('button', { name: 'Schreibpause verhängen' }).click();
  await expect(o.getByRole('dialog', { name: nick }).getByText('Kurze Pause').first()).toBeVisible();
  await o.getByRole('dialog', { name: nick }).getByRole('button', { name: 'Schließen' }).click();
  await o.getByRole('radio', { name: 'Mit Maßnahme' }).or(o.getByRole('button', { name: 'Mit Maßnahme' })).first().click();
  await o.locator('.case-row').filter({ hasText: nick }).click();
  await o.getByRole('button', { name: 'Aufheben' }).click();
  await o.getByLabel(/Begründung/).fill('Erledigt');
  await o.getByRole('dialog', { name: 'Maßnahme aufheben' }).getByRole('button', { name: 'Aufheben' }).click();
  await expect(o.getByText('Keine aktive Maßnahme.')).toBeVisible();
  await o.getByRole('button', { name: 'Neues Passwort' }).click();
  await o.getByLabel(/Begründung/).fill('Am Telefon geprüft');
  await o.getByRole('button', { name: 'Link erstellen' }).click();
  // With mail the link goes to the person alone, the team never sees it.
  await expect(o.getByText(/per E-Mail/).first()).toBeVisible();
  expect((await mailTo(`${nick}@example.org`, /Neues Passwort/)).text).toContain('/#/reset/');
  await m.goto('./#/notices');
  await expect(m.locator('.notice').filter({ hasText: 'Hat drei Neuen geholfen' })).toBeVisible();
  await expect(m.locator('.notice').filter({ hasText: 'neues Passwort' })).toBeVisible();
  await m.goto('./#/fortschritt');
  await expect(m.getByRole('progressbar', { name: /Weg zu Level 2/ })).toBeVisible();
  await expect(m.getByText(/Vom Team bestätigte Beiträge/)).toBeVisible();

  // Invitations: with days and link; withdrawing asks first.
  await o.goto('./#/council/invites');
  await o.getByLabel('Notiz zur Einladung').fill(`Runde ${nick}`);
  await o.getByLabel('Gültigkeit').selectOption('7');
  await o.getByRole('button', { name: 'Einladung erstellen' }).click();
  await expect(o.getByRole('button', { name: 'Link teilen' })).toBeVisible();
  const invite = o.locator('.blocklist li').filter({ hasText: `Runde ${nick}` });
  await invite.getByRole('button', { name: 'Zurückziehen' }).click();
  await o.getByRole('dialog').getByRole('button', { name: 'Zurückziehen' }).click();
  await expect(invite).toContainText('zurückgezogen');

  // A fault in somebody's app shows up in the operation view, without personal parts.
  await m.evaluate(() => {
    const e = new TypeError('Probe für max@example.org');
    e.stack = 'x@https://h/assets/index-abc.js:1:42';
    window.dispatchEvent(new CustomEvent('onyviq:fault', { detail: e }));
  });
  await o.goto('./#/council/ops');
  await expect(o.locator('.fault').filter({ hasText: 'Probe für <mail>' })).toContainText('index-abc.js:1:42');
  await clean(o, 'ops');
  await o.goto('./#/council/audit');
  await o.getByLabel('Audit durchsuchen').fill('password-link');
  await expect(o.locator('tbody tr').filter({ hasText: boss })).toHaveCount(1);
});

test('games: two people play a short round', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Reiher'), uniqueNick('Star')];
  const [a, b] = [await person(browser, an), await person(browser, bn)];
  await send(b, `Wer spielt mit ${bn}?`);
  await row(a, `Wer spielt mit ${bn}?`).locator('.msg__nick, .avatar, button').first().click();
  await a.getByRole('dialog').getByRole('button', { name: /Nachricht|Anfrage/ }).first().click();
  const go = a.getByRole('dialog').getByRole('button', { name: /senden/i });
  if (await go.count()) await go.first().click();
  await b.goto('./#/private');
  await b.getByRole('radio', { name: /Anfragen/ }).or(b.getByRole('button', { name: /Anfragen/ })).first().click();
  await b.locator('.conv-item').first().click();
  await b.getByRole('button', { name: 'Annehmen' }).click();
  await a.goto('./#/private');
  await a.locator('.conv-item').first().click();
  await a.getByRole('button', { name: 'Gesprächsoptionen' }).click();
  await a.getByRole('button', { name: 'Zusammen spielen' }).click();
  await a.getByRole('button', { name: /Drei in einer Reihe/ }).click();
  await b.locator('.game-bar').getByRole('button', { name: 'Öffnen' }).click();
  await b.getByRole('button', { name: 'Mitspielen' }).click();
  for (const [who, cell] of [[a, 0], [b, 3], [a, 1], [b, 4], [a, 2]] as const) {
    const field = who.locator('.board__cell').nth(cell);
    await expect(field).toBeEnabled();
    await field.click();
  }
  await expect(a.getByText('Du hast gewonnen.')).toBeVisible();
  await expect(b.getByText(`${an} hat gewonnen.`)).toBeVisible();
  await clean(b, 'game');
});

test('signal: an item needs a second person before anybody reads it, and the module can be switched off while the app runs', async ({ browser }) => {
  const { page: w } = await team(browser, uniqueNick('Schreiberin'), 'editor');
  const { page: p } = await team(browser, uniqueNick('Prueferin'), 'editor');
  await w.goto('./#/council/signal');
  await w.getByRole('button', { name: 'Eintrag schreiben' }).click();
  await w.getByLabel('Titel').fill('Bücherei öffnet länger');
  await w.getByLabel('Text', { exact: true }).fill('Ab nächster Woche hat die Bücherei auch abends geöffnet.');
  await w.getByLabel('Quelle', { exact: true }).fill('Stadt Beispielhausen');
  await w.getByRole('button', { name: 'Entwurf speichern' }).click();
  await w.getByRole('button', { name: 'Zur Prüfung' }).click();
  await expect(w.getByRole('button', { name: 'Veröffentlichen' })).toHaveCount(0);
  await p.goto('./#/council/signal');
  await p.getByRole('button', { name: 'Veröffentlichen' }).click();
  const reader = await person(browser, uniqueNick('Leser'));
  await reader.goto('./#/signal');
  await expect(reader.getByRole('heading', { name: 'Bücherei öffnet länger' })).toBeVisible();
  await clean(reader, 'signal');

  // In the same test, so that no other one loses the module underneath it.
  const { page: o } = await team(browser, uniqueNick('Inhaber'), 'owner');
  const reason = (text: string) => o.getByRole('dialog').getByLabel(/Begründung/).fill(text);
  await o.goto('./#/council/ops');
  const line = o.locator('.blocklist li').filter({ hasText: 'Signal' });
  await line.getByRole('button', { name: 'Abschalten' }).click();
  await reason('Kurze Prüfung im Test');
  await o.getByRole('dialog').getByRole('button', { name: 'Abschalten' }).click();
  await expect(line).toContainText('aus');
  await expect(reader.getByRole('heading', { name: 'Dieser Bereich ist deaktiviert' })).toBeVisible({ timeout: 15_000 });
  await expect(reader.getByText('Bücherei öffnet länger')).toHaveCount(0);
  await line.getByRole('button', { name: 'Einschalten' }).click();
  await reason('Prüfung beendet');
  await o.getByRole('dialog').getByRole('button', { name: 'Einschalten' }).click();
  await expect(line).toContainText('· an');
});

test('changed terms: agree to go on, own data stays reachable', async ({ browser }) => {
  const nick = uniqueNick('Biber');
  const page = await person(browser, nick);
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  await db.query("update users set terms_version = 'alt' where email_key = $1", [`${nick.toLowerCase()}@example.org`]);
  await db.end();
  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Neue Nutzungsbedingungen' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Zu meinen Daten' }).click();
  await expect(page.getByRole('button', { name: 'Konto löschen' })).toBeVisible();
  await page.goto('./#/global');
  await sheet.getByRole('button', { name: 'Ich stimme zu' }).click();
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.composer__input').first()).toBeVisible();
  await expect(sheet).toHaveCount(0);
});
