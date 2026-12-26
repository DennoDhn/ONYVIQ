import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, linkIn, mailTo, newPerson, person, register, uniqueNick } from './helpers';
import { sideways } from './sideways';

/** What members use since 0.9, in all three engines. Mail goes to a stand-in on this machine. */
const fine = async (page: Page, where: string) => {
  await page.waitForTimeout(350);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  await expect.poll(() => sideways(page), { message: where }).toEqual([]);
};
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

test('first steps: topics, region and a room; opened again later, everything is still there', async ({ browser }) => {
  const page = await newPerson(browser);
  const nick = uniqueNick('Elster');
  await register(page, nick, { welcome: true });
  const dialog = page.getByRole('dialog');
  await button(page, 'Weiter').click();
  await dialog.locator('.chips--lg button').first().click();
  await expect(dialog.locator('.chips--lg button').first()).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Region angeben (freiwillig)').click();
  await page.getByLabel('Land').selectOption('DE');
  await page.getByLabel('Bundesland').selectOption('DE-MV');
  await page.getByLabel('Postleitzahl (freiwillig)').fill('123');
  await button(page, 'Region speichern').click();
  await expect(dialog.locator('.is-error')).toBeVisible();
  await page.getByLabel('Postleitzahl (freiwillig)').fill('18055');
  await button(page, 'Region speichern').click();
  await expect(page.getByText('Region gespeichert')).toBeVisible();
  await button(page, 'Weiter').click();
  const join = dialog.getByRole('button', { name: /beitreten$/ }).first();
  const room = (await join.getAttribute('aria-label'))!.replace(' beitreten', '');
  await join.click();
  await expect(dialog.getByRole('button', { name: `${room} verlassen` })).toBeVisible();
  await button(page, 'Weiter').click();
  await dialog.getByText('Lesebestätigungen').click();
  await button(page, 'Weiter').click();
  await fine(page, 'install step');
  await button(page, 'Zum Chat').click();
  await expect(page.locator('.composer__input').first()).toBeVisible();

  await page.goto('./#/rooms');
  await expect(page.locator('.room-item').filter({ hasText: room }).first()).toBeVisible();
  await page.goto('./#/profile');
  await button(page, 'Region ansehen oder ändern').click();
  await expect(page.getByLabel('Postleitzahl (freiwillig)')).toHaveValue('18055');
  await button(page, 'Angabe löschen').click();
  await expect(page.getByText('Region gelöscht')).toBeVisible();
  await button(page, 'Erste Schritte zeigen').click();
  await expect(page.getByRole('dialog', { name: `Willkommen, ${nick}` })).toBeVisible();
  await button(page, 'Überspringen').click();
  await page.reload();
  await expect(page.locator('.app-version')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('support: ask, add something, close, open again', async ({ browser }) => {
  const page = await person(browser, uniqueNick('Reiher'));
  await page.goto('./#/support');
  await page.getByLabel('Worum geht es?').selectOption({ index: 1 });
  await page.getByLabel('Betreff').fill('Bild lädt nicht');
  await page.getByLabel('Beschreibung').fill('Seit heute Morgen bleibt mein Bild grau.');
  await button(page, 'Anfrage senden').click();
  await expect(page.locator('.thread__item')).toHaveCount(1);
  await page.getByLabel('Antworten').fill('Nur im WLAN.');
  await button(page, 'Senden').click();
  await expect(page.locator('.thread__item')).toHaveCount(2);
  await fine(page, 'ticket');
  await button(page, 'Erledigt, schließen').click();
  await expect(page.getByText('Geschlossen')).toBeVisible();
  await page.getByLabel('Doch noch nicht erledigt?').fill('Es passiert wieder.');
  await button(page, 'Wieder öffnen').click();
  await expect(page.getByText('Offen', { exact: true })).toBeVisible();
  await button(page, 'Zurück zu den Anfragen').click();
  await expect(page.locator('.case-list')).toContainText('Bild lädt nicht');
  await fine(page, 'support');
});

test('a forgotten password is replaced through the mail, once', async ({ browser }) => {
  const page = await newPerson(browser);
  const nick = uniqueNick('Dommel');
  await register(page, nick);
  const address = `${nick.toLowerCase()}@example.org`;
  const first = await mailTo(address, /bestätige deine E-Mail/);
  await page.goto(`.${linkIn(first, 'verify')}`);
  await button(page, /bestätigen/i).click();
  await expect(page.getByText(/bestätigt/i).first()).toBeVisible();
  const other = await newPerson(browser);
  await other.goto('./#/welcome/forgot');
  await other.getByLabel('E-Mail-Adresse').fill(address);
  await other.locator('form button[type=submit]').click();
  const mail = await mailTo(address, /Neues Passwort/);
  expect(mail.html).toContain('<html');
  const link = `.${linkIn(mail, 'reset')}`;
  await other.goto(link);
  await other.locator('input[autocomplete=new-password]').fill(`${PASSWORD}-neu`);
  await other.locator('form button[type=submit]').click();
  await mailTo(address, /Passwort wurde geändert/);
  // Used up: the same link does nothing any more.
  const third = await newPerson(browser);
  await third.goto(link);
  await third.locator('input[autocomplete=new-password]').fill(`${PASSWORD}-alt`);
  await third.locator('form button[type=submit]').click();
  await expect(third.locator('.form-error')).toBeVisible();
  await third.goto('./#/welcome/login');
  await third.getByLabel('E-Mail-Adresse').fill(address);
  await third.getByLabel('Passwort').fill(`${PASSWORD}-neu`);
  await button(third, 'Anmelden').click();
  await expect(third.locator('.composer__input').first()).toBeVisible();
});

test('newsletter: nothing before the second yes, and one click ends it', async ({ browser }) => {
  const nick = uniqueNick('Amsel');
  const page = await person(browser, nick);
  await page.goto('./#/newsletter');
  await expect(page.getByRole('switch', { checked: true })).toHaveCount(0);
  await page.getByRole('switch').first().click();
  await button(page, 'Newsletter bestellen').click();
  const mail = await mailTo(`${nick}@example.org`, /bestätige den Newsletter/);
  await fine(page, 'newsletter');
  const out = await newPerson(browser);
  await out.goto(`.${linkIn(mail, 'newsletter')}`);
  await button(out, 'Newsletter bestätigen').click();
  await expect(out.getByText('Newsletter bestellt')).toBeVisible();
  await page.reload();
  await button(page, 'Abbestellen').click();
  await expect(button(page, 'Newsletter bestellen')).toBeVisible();
});

test('rooms are found with a typing error, and what was visited stays on the device', async ({ browser }) => {
  const page = await person(browser, uniqueNick('Kranich'));
  await page.goto('./#/rooms');
  const name = (await page.locator('.room-item .room-item__name').first().innerText()).trim();
  const swapped = name.length > 5 ? name.slice(0, 2) + name[3] + name[2] + name.slice(4) : name;
  await page.getByRole('searchbox').or(page.getByPlaceholder(/suchen/i)).first().fill(swapped);
  await expect(page.locator('.room-item').first()).toContainText(name);
  await page.locator('.room-item__main').first().click();
  // The address changes before the room is there. Only a room that was shown counts as visited.
  await expect(page).toHaveURL(/#\/rooms\/.+/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('onyviq.recent'))).not.toBeNull();
  await page.goto('./#/rooms');
  // The row "Zuletzt besucht" itself appears from the seventh room on.
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('onyviq.recent')!) as string[]).length)).toBe(1);
  await fine(page, 'rooms');
  await page.goto('./#/profile');
  await button(page, 'Abmelden').click();
  await expect(page.locator('.welcome__brand')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('onyviq.recent'))).toBeNull();
});
