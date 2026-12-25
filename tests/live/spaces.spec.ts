import AxeBuilder from '@axe-core/playwright';
import pg from 'pg';
import { expect, test, type Page } from '@playwright/test';
import { liveEnv, newPerson, person, row, send, team, uniqueNick } from './helpers';

const clean = async (page: Page, where: string) => {
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
};
const sql = async (text: string, args: unknown[] = []) => {
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  try {
    return (await db.query(text, args)).rows;
  } finally {
    await db.end();
  }
};
const mail = (nick: string) => `${nick.toLowerCase()}@example.org`;
const reason = (p: Page, text: string) => p.getByRole('dialog').getByLabel(/Begründung/).fill(text);

test('the first page leads through signing in into the rooms', async ({ browser }) => {
  const nick = uniqueNick('Reiher');
  await person(browser, nick);
  const page = await newPerson(browser);
  await page.goto('./');
  await expect(page.locator('.highlight').filter({ hasText: 'Räume' })).toContainText('Themenwelten');
  await page.locator('.highlight').filter({ hasText: 'Räume' }).click();
  await page.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await page.getByLabel('Passwort').fill('kupfer-regen-tasse');
  await page.getByRole('button', { name: 'Anmelden', exact: true }).last().click();
  await expect(page).toHaveURL(/#\/rooms/);
  await expect(page.getByRole('heading', { name: 'Themenwelten' })).toBeVisible();
  await clean(page, 'rooms');
});

test('a protected room: ask, be let in, be removed while reading, complain', async ({ browser }) => {
  test.setTimeout(150_000);
  const { page: o } = await team(browser, uniqueNick('Lotse'), 'administrator');
  const hostNick = uniqueNick('Wirt');
  const h = await team(browser, hostNick, 'supporter');
  const nick = uniqueNick('Gast');
  const m = await person(browser, nick);
  const name = `Runde ${nick}`;

  await o.goto('./#/council/rooms');
  await o.getByRole('button', { name: 'Raum anlegen' }).click();
  await o.getByLabel('Name').fill(name);
  await o.getByLabel('Beschreibung').fill('Kleiner Kreis mit Anfrage.');
  await o.getByRole('dialog').getByRole('combobox', { name: /^Thema/ }).selectOption({ index: 2 });
  await o.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(o.getByText('Raum angelegt')).toBeVisible();
  await o.locator('.blocklist li').filter({ hasText: name }).getByRole('button', { name: /verwalten/ }).click();
  await o.getByRole('dialog').getByLabel('Zugang').selectOption('protected');
  await reason(o, 'Der Kreis soll klein bleiben');
  await o.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(o.getByText('Raum aktualisiert')).toBeVisible();
  const [room] = await sql('select id from rooms where name = $1', [name]);
  const [host] = await sql('select id from users where email_key = $1', [mail(hostNick)]);
  await sql(`insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, 'host', 'room', $2)`, [host.id, room.id]);
  await sql('update rooms set host_id = $1 where id = $2', [host.id, room.id]);
  await sql('insert into room_access (room_id, user_id, via) values ($1, $2, $3) on conflict do nothing', [room.id, host.id, 'assignment']);
  await h.page.reload();

  await m.goto(`./#/rooms/${room.id}`);
  await expect(m.locator('.gate')).toBeVisible();
  await clean(m, 'gate');
  await m.getByRole('button', { name: 'Zugang anfragen' }).click();
  await expect(m.locator('.gate').getByRole('status')).toContainText('wird geprüft');

  await h.page.goto('./#/council/access');
  const ask = h.page.locator('.cards li').filter({ hasText: name });
  await expect(ask).toContainText(nick);
  await clean(h.page, 'access');
  await ask.getByRole('button', { name: 'Freigeben' }).click();
  await reason(h.page, 'Kennt die Regeln des Kreises');
  await h.page.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  await expect(ask).toHaveCount(0);

  // Without reloading: the door opens.
  await expect(m.locator('.gate')).toHaveCount(0, { timeout: 15_000 });
  const join = m.getByRole('button', { name: /beitreten$/ });
  if (await join.isVisible()) await join.click();
  await send(m, 'Danke für die Aufnahme');
  await expect(row(m, 'Danke für die Aufnahme')).toBeVisible();

  await h.page.getByRole('radio', { name: 'Freigaben' }).click();
  await h.page.locator('.blocklist li').filter({ hasText: nick }).getByRole('button', { name: 'Entziehen' }).click();
  await reason(h.page, 'Hat Inhalte weitergegeben');
  await h.page.getByRole('dialog').getByRole('button', { name: 'Entziehen' }).click();
  await expect(m.locator('.gate')).toBeVisible({ timeout: 15_000 });
  await expect(m.getByText('Danke für die Aufnahme')).toHaveCount(0);

  await m.goto('./#/profile/zugang');
  const decision = m.locator('.cards li').filter({ hasText: 'Hat Inhalte weitergegeben' });
  await decision.getByRole('button', { name: 'Beschwerde einlegen' }).click();
  await m.getByLabel('Was spricht gegen die Entscheidung?').fill('Das war jemand anderes, bitte prüfen.');
  await m.getByRole('button', { name: 'Absenden' }).click();
  await expect(decision).toContainText('wird geprüft');
  await clean(m, 'trust');

  await o.goto('./#/council/access');
  await o.getByRole('radio', { name: /Beschwerden/ }).click();
  const complaint = o.locator('.cards li').filter({ hasText: name });
  await complaint.getByRole('button', { name: 'Entscheidung aufheben' }).click();
  await reason(o, 'Die Weitergabe kam von anderer Stelle');
  await o.getByRole('button', { name: 'Antwort senden' }).click();
  await expect(decision).toContainText('hatte Erfolg', { timeout: 15_000 });
});

test('the Safe Zone: closed until released, admission, pseudonym, no trace outside', async ({ browser }) => {
  test.setTimeout(170_000);
  const outsider = await person(browser, uniqueNick('Aussen'));
  await outsider.goto('./#/rooms');
  await expect(outsider.getByRole('heading', { name: 'Themenwelten' })).toBeVisible();
  await expect(outsider.locator('.area-entry')).toHaveCount(0);

  const { page: o } = await team(browser, uniqueNick('Leitung'), 'administrator');
  await o.goto('./#/council/areas');
  await expect(o.getByRole('button', { name: 'Bereich öffnen' })).toBeDisabled();
  await clean(o, 'areas');

  // The area needs assigned moderators and a release note before it can open.
  const mods: string[] = [];
  let reviewer!: Page;
  for (const base of ['Hilde', 'Marta', 'Paula']) {
    const n = uniqueNick(base);
    mods.push(n);
    const t = await team(browser, n, 'supporter');
    if (base === 'Paula') reviewer = t.page;
    else await t.page.close();
  }
  for (const [i, n] of mods.entries()) {
    const [u] = await sql('select id from users where email_key = $1', [mail(n)]);
    await sql(`insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, $2, 'area', 'safe-zone')`, [u.id, ['senior-moderator', 'moderator', 'trustreviewer'][i]]);
  }
  await o.goto('./#/council/areas');
  await o.reload();
  await o.getByRole('button', { name: 'Einrichten' }).click();
  await o.getByLabel(/Aufnahmeverfahren/).fill('Kurzes Gespräch mit einer Moderatorin. Dieses Verfahren gilt nur für diesen Test und für niemanden sonst.');
  await o.getByLabel('Vermerk zur Freigabe').fill('Nur Testumgebung, keine echte Freigabe.');
  await reason(o, 'Einrichtung im Test');
  await o.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await expect(o.getByRole('dialog')).toHaveCount(0);
  await expect(o.locator('.check-list li:not(.is-done)')).toHaveCount(0);
  await o.getByRole('button', { name: 'Bereich öffnen' }).click();
  await reason(o, 'Öffnung im Test');
  await o.getByRole('dialog').getByRole('button', { name: 'Öffnen' }).click();
  await expect(o.getByRole('button', { name: 'Bereich schließen' })).toBeVisible();

  await o.goto('./#/council/rooms');
  await o.getByRole('button', { name: 'Raum anlegen' }).click();
  await o.getByLabel('Name').fill('Ankommen');
  await o.getByLabel('Beschreibung').fill('Hier fangen wir gemeinsam an.');
  await o.getByRole('dialog').getByRole('combobox', { name: /^Thema/ }).selectOption({ label: 'Vertraulicher Erfahrungsaustausch' });
  await o.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
  await expect(o.getByText('Raum angelegt')).toBeVisible();

  const nick = uniqueNick('Mitglied');
  const m = await person(browser, nick);
  await m.goto('./#/rooms');
  await m.locator('.area-entry').click();
  await expect(m).toHaveURL(/safe-zone/);
  await clean(m, 'safe zone, outside');
  await m.getByRole('button', { name: 'Aufnahme beantragen' }).click();
  await expect(m.getByText(/Dein Antrag wird geprüft/)).toBeVisible();
  // Whoever sets the area up does not see who applies. Who reviews does, and nothing else.
  await o.goto('./#/council/access');
  await expect(o.locator('.council-body')).toBeVisible();
  await o.waitForTimeout(500);
  await expect(o.getByText(nick)).toHaveCount(0);
  await reviewer.goto('./#/council/access');
  await reviewer.reload();
  await reviewer.locator('.cards li').filter({ hasText: nick }).getByRole('button', { name: 'Freigeben' }).click();
  await reason(reviewer, 'Gespräch geführt');
  await reviewer.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  await expect(reviewer.getByRole('dialog')).toHaveCount(0);

  await expect(m.getByRole('switch', { name: /Pseudonym/ })).toBeChecked();
  await m.getByLabel('Dein Pseudonym').fill('Mondviole');
  await m.getByRole('checkbox', { name: /behandle vertraulich/ }).check();
  await m.getByRole('button', { name: 'Bereich betreten' }).click();
  await expect(m.getByRole('heading', { name: 'Räume' })).toBeVisible();
  await clean(m, 'safe zone, inside');
  await m.locator('.room-item__main').first().click();
  const join = m.getByRole('button', { name: /beitreten$/ });
  await expect(join.or(m.locator('.composer__input').first())).toBeVisible();
  if (await join.isVisible()) await join.click();
  await send(m, 'Ein vertraulicher Satz');
  await expect(row(m, 'Ein vertraulicher Satz')).toContainText('Mondviole');
  await expect(row(m, 'Ein vertraulicher Satz')).not.toContainText(nick);

  // Outside nothing of it: not in the list, not by address.
  const address = new URL(m.url()).hash;
  await outsider.goto(`./${address}`);
  await expect(outsider.getByText('Raum nicht verfügbar')).toBeVisible();
  await expect(outsider.getByText('Ein vertraulicher Satz')).toHaveCount(0);

  await m.getByRole('button', { name: 'Schnell verlassen' }).click();
  await expect(m).toHaveURL(/#\/global/);

  await o.goto('./#/council/areas');
  await o.getByRole('button', { name: 'Bereich schließen' }).click();
  await reason(o, 'Ende des Tests');
  await o.getByRole('dialog').getByRole('button', { name: 'Schließen', exact: true }).last().click();
  await m.goto(`./${address}`);
  await expect(m.getByText('Raum nicht verfügbar')).toBeVisible();
});

test('a module can be switched off while the app runs', async ({ browser }) => {
  const { page: o } = await team(browser, uniqueNick('Inhaber'), 'owner');
  const m = await person(browser, uniqueNick('Spieler'));
  await expect(m.getByRole('button', { name: 'Signal' }).first()).toBeAttached();
  await o.goto('./#/council/ops');
  const line = o.locator('.blocklist li').filter({ hasText: 'Signal' });
  await line.getByRole('button', { name: 'Abschalten' }).click();
  await reason(o, 'Kurze Prüfung im Test');
  await o.getByRole('dialog').getByRole('button', { name: 'Abschalten' }).click();
  await expect(line).toContainText('aus');
  await expect(m.getByRole('button', { name: 'Signal' })).toHaveCount(0, { timeout: 15_000 });
  await line.getByRole('button', { name: 'Einschalten' }).click();
  await reason(o, 'Prüfung beendet');
  await o.getByRole('dialog').getByRole('button', { name: 'Einschalten' }).click();
  await expect(line).toContainText('· an');
});
