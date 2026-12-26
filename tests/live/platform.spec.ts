import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { arrive, linkIn, liveEnv, mailTo, person, team, uniqueNick } from './helpers';
import { sideways } from './sideways';

/** The new parts of the Council against the real server. Resend is replaced by a stand-in. */
const fine = async (page: Page, where: string) => {
  await page.waitForTimeout(350);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  await expect.poll(() => sideways(page), { message: where }).toEqual([]);
};
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

test('support: a request is answered, the member hears of it at once and by mail', async ({ browser }) => {
  const nick = uniqueNick('Zeisig');
  const [{ page: s }, m] = [await team(browser, uniqueNick('Hilfe'), 'supporter'), await person(browser, nick)];
  await s.goto('./#/council/tickets');
  await expect(s.locator('.council-tabs, .council-picker').first()).toBeAttached();
  const subject = `Ton fehlt ${nick}`;
  // Mail goes only to confirmed addresses.
  await m.goto(`.${linkIn(await mailTo(`${nick}@example.org`, /bestätige deine E-Mail/), 'verify')}`);
  await button(m, /bestätigen/i).click();
  await expect(m.getByText(/bestätigt/i).first()).toBeVisible();
  // Mail about answers is a wish of the person, not the rule.
  await m.goto('./#/profile');
  await m.getByText('E-Mail bei Antworten des Supports').click();
  await m.goto('./#/support');
  await m.getByLabel('Worum geht es?').selectOption({ index: 1 });
  await m.getByLabel('Betreff').fill(subject);
  await m.getByLabel('Beschreibung').fill('Ich höre keinen Hinweiston mehr.');
  await button(m, 'Anfrage senden').click();
  await expect(m.locator('.thread__item')).toHaveCount(1);
  // Without reloading: the desk is told.
  const line = s.locator('.desk__row').filter({ hasText: subject });
  await expect(line).toBeVisible({ timeout: 15_000 });
  await fine(s, 'tickets');
  await line.click();
  await s.getByLabel('Priorität').selectOption('high');
  await button(s, 'Interne Notiz').click();
  await s.locator('textarea').fill('Nur für uns: Gerät prüfen');
  await button(s, 'Notiz speichern').click();
  await expect(s.locator('li.thread__item--note')).toContainText('Nur für uns');
  await button(s, 'Antwort').click();
  await s.locator('textarea').fill('Bitte schalte den Ton im Profil ein.');
  await button(s, 'Antworten').click();
  await expect(s.locator('.thread')).toContainText('Bitte schalte den Ton');
  await fine(s, 'ticket');
  await expect(m.locator('.thread')).toContainText('Bitte schalte den Ton', { timeout: 15_000 });
  await expect(m.locator('.thread')).not.toContainText('Nur für uns');
  const mail = await mailTo(`${nick}@example.org`, /Antwort auf deine Anfrage/);
  expect(mail.text).not.toContain('Bitte schalte den Ton');
  await s.goto('./#/council/tickets');
  await s.getByRole('radio', { name: 'Zahlen' }).or(button(s, 'Zahlen')).first().click();
  await expect(s.getByText('Laufende Anfragen')).toBeVisible();
  await fine(s, 'ticket figures');
});

test('mailboxes: a mail arrives, is shown as plain text, answered and archived; support sees no confidential box', async ({ browser }) => {
  const { page: a } = await team(browser, uniqueNick('Post'), 'administrator');
  const subject = uniqueNick('Kooperation ');
  await a.goto('./#/council/mail');
  await arrive({ from: 'Ada Beispiel <ada@example.org>', to: 'kontakt@onyviq.de', subject, html: '<p>Guten Tag</p><script>window.hacked=1</script><img src=x onerror="window.hacked=1">' });
  const line = a.locator('.desk__row').filter({ hasText: subject });
  await expect(line).toBeVisible({ timeout: 15_000 });
  await fine(a, 'mail');
  await line.click();
  await expect(a.locator('.thread')).toContainText('Guten Tag');
  expect(await a.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  await expect(a.locator('.thread img, .thread script')).toHaveCount(0);
  await a.locator('textarea').fill('Danke, wir melden uns.');
  // Kept as a draft while writing: a reload loses nothing.
  await a.waitForResponse((r) => r.url().includes('/mail/drafts') && r.ok());
  await a.reload();
  await expect(a.locator('textarea')).toHaveValue('Danke, wir melden uns.');
  await button(a, 'Senden').click();
  const mail = await mailTo('ada@example.org', new RegExp(subject));
  expect(mail.text).toContain('Danke, wir melden uns.');
  expect(mail.from).toContain('kontakt@');
  await expect(a.locator('.thread')).toContainText('Danke, wir melden uns.');
  await fine(a, 'mail thread');
  await button(a, 'Archivieren').click();
  await expect(a.locator('.desk__row').filter({ hasText: subject })).toHaveCount(0);
  await a.getByRole('radio', { name: 'Versand und Zahlen' }).or(button(a, 'Versand und Zahlen')).first().click();
  await expect(a.getByText('In der Warteschlange')).toBeVisible();
  await fine(a, 'mail figures');

  const { page: s } = await team(browser, uniqueNick('Hilfe'), 'supporter');
  await s.goto('./#/council/mail');
  const boxes = s.getByLabel('Postfach', { exact: true });
  await expect(boxes).toContainText('support@');
  await expect(boxes).not.toContainText(/datenschutz@|security@|moderation@/);
});

test('newsletter: written by one, released by another; announcement reaches the members', async ({ browser }) => {
  const nick = uniqueNick('Star');
  const { page: w } = await team(browser, uniqueNick('Feder'), 'newseditor');
  const { page: r } = await team(browser, uniqueNick('Chef'), 'owner');
  const m = await person(browser, nick);
  const subject = uniqueNick('Neues im Dezember ');
  await w.goto('./#/council/newsletter');
  await button(w, 'Neue Ausgabe').click();
  await w.getByLabel('Betreff').fill(subject);
  await w.getByRole('dialog').getByLabel('Text', { exact: false }).last().fill('# Viel passiert\n\nEs gibt neue Räume und [mehr](https://onyviq.de).');
  await button(w, 'Vorschau').click();
  await expect(w.frameLocator('.mail-frame').getByText('Viel passiert')).toBeVisible();
  await fine(w, 'newsletter preview');
  await w.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  await button(w, 'Speichern').click();
  const line = w.locator('.cards li').filter({ hasText: subject });
  await line.getByRole('button', { name: 'Zur Freigabe' }).click();
  await expect(line).toContainText('Wartet auf Freigabe');
  await expect(line.getByRole('button', { name: /freigeben/ })).toHaveCount(0);
  await r.goto('./#/council/newsletter');
  await r.locator('.cards li').filter({ hasText: subject }).getByRole('button', { name: 'Prüfen und freigeben' }).click();
  await button(r, 'Jetzt versenden').click();
  await expect(r.locator('.cards li').filter({ hasText: subject })).toContainText(/Versendet|Wird versendet|Geplant/);

  await r.goto('./#/council/announce');
  const title = uniqueNick('Wartung ');
  await r.getByLabel('Titel').fill(title);
  await r.getByLabel('Text').fill('Heute Abend sind wir kurz nicht da.');
  await r.getByLabel('Empfänger').last().selectOption('all');
  await button(r, 'Veröffentlichen').click();
  await r.getByRole('dialog').getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(r.locator('.cards')).toContainText(title);
  await fine(r, 'announce');
  await m.goto('./#/notices');
  await expect(m.locator('.notice').filter({ hasText: title })).toBeVisible({ timeout: 15_000 });
});

test('wishes: proposed, opened by the team, voted once, declined only with a reason', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Specht'), uniqueNick('Meise')];
  const [a, b] = [await person(browser, an), await person(browser, bn)];
  const { page: t } = await team(browser, uniqueNick('Rat'), 'administrator');
  const title = uniqueNick('Eigene Farben für Räume ');
  await a.goto('./#/wishes');
  await button(a, 'Vorschlag machen').click();
  await a.getByLabel('Titel').fill(title);
  await a.getByLabel('Beschreibung').fill('Dann erkenne ich Räume schneller wieder.');
  await button(a, 'Einreichen').click();
  await expect(a.getByText('Das Team prüft deinen Vorschlag')).toBeVisible();
  await fine(a, 'wishes');
  await t.goto('./#/council/wishes');
  await t.locator('.desk__row').filter({ hasText: title }).click();
  await fine(t, 'wish');
  await button(t, 'Entscheiden').click();
  await expect(t.getByRole('dialog')).toHaveCount(0);
  // Votes count from the third day on, against accounts made only for voting.
  await b.goto('./#/wishes');
  await b.locator('.wish').filter({ hasText: title }).getByRole('button', { name: /Stimme/ }).click();
  await expect(b.getByText(/zwei Tage alt/)).toBeVisible();
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  await db.query("update users set created_at = now() - interval '3 days' where email_key = $1", [`${bn.toLowerCase()}@example.org`]);
  await db.end();
  await b.reload();
  const wish = b.locator('.wish').filter({ hasText: title });
  await wish.getByRole('button', { name: /Stimme/ }).click();
  await expect(wish.getByRole('button', { name: /^2 Stimmen/ })).toBeVisible();
  await expect(wish).not.toContainText(an);
  await t.locator('.desk__row').filter({ hasText: title }).click();
  await t.getByRole('dialog').getByLabel('Status').selectOption('declined');
  await t.getByRole('dialog').getByLabel(/^Antwort für alle/).fill('');
  await expect(button(t, 'Speichern')).toBeDisabled();
  await t.getByRole('dialog').getByLabel(/^Antwort für alle/).fill('Das würde die Räume zu bunt machen.');
  await button(t, 'Speichern').click();
  await a.goto('./#/notices');
  await expect(a.locator('.notice').filter({ hasText: title }).first()).toBeVisible();
});

test('figures, recommendations, export and server', async ({ browser }) => {
  const nick = uniqueNick('Zahl');
  const { page: o } = await team(browser, nick, 'owner');
  await o.goto('./#/council/insights');
  await expect(o.getByText('Aufrufe der App')).toBeVisible();
  await fine(o, 'insights');
  await o.goto('./#/council/advice');
  await expect(o.getByText(/ohne KI-Dienst/)).toBeVisible();
  await fine(o, 'advice');
  await o.goto('./#/council/server');
  await expect(o.getByText('Freier Arbeitsspeicher').first()).toBeVisible();
  await fine(o, 'server');
  await o.goto('./#/council/export');
  await button(o, 'Export erstellen').click();
  await expect(o.getByText('Export ist bereit')).toBeVisible({ timeout: 20_000 });
  const [file] = await Promise.all([o.waitForEvent('download'), o.getByRole('link', { name: /herunterladen/ }).first().click()]);
  const zip = readFileSync(await file.path());
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  await o.getByLabel('Wofür').fill('Prüfung');
  await button(o, 'Zugang anlegen').click();
  const token = (await o.locator('.token-once').innerText()).trim();
  await o.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
  const list = (auth: string) => fetch(`${liveEnv().env.APP_ORIGIN}/api/intelligence/exports`, { headers: { authorization: `Bearer ${auth}` } });
  expect((await list(token)).status).toBe(200);
  expect((await list(`${token}x`)).status).toBe(401);
  await fine(o, 'export');
  await button(o, 'Widerrufen').first().click();
  await expect(o.getByText(/^Widerrufen ·/).first()).toBeVisible();
  expect((await list(token)).status).toBe(401);
  // Each person sees only what the role is for.
  const { page: a } = await team(browser, uniqueNick('Analyse'), 'analyst');
  await a.goto('./#/council/insights');
  await expect(a.getByText('Aufrufe der App')).toBeVisible();
  for (const name of ['Postfächer', 'Anfragen', 'Konten', 'Audit']) await expect(a.locator('.council-tabs').getByText(name, { exact: true })).toHaveCount(0);
});
