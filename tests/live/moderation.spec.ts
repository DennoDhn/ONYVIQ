import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { actions, person, row, send, team, uniqueNick } from './helpers';

test('a moderator works a report off, the person concerned objects, somebody else decides', async ({ browser }) => {
  test.setTimeout(150_000);
  const [mod, admin] = await Promise.all([team(browser, uniqueNick('Lotsin'), 'moderator'), team(browser, uniqueNick('Rat'), 'administrator')]).then((l) => l.map((x) => x.page) as [typeof l[0]['page'], typeof l[0]['page']]);
  const [an, bn] = [uniqueNick('Weide'), uniqueNick('Pappel')];
  const [a, b] = await Promise.all([person(browser, an), person(browser, bn)]);
  const text = `Grober Satz von ${bn}`;
  await send(b, text);

  // The report: the person learns that it arrived.
  await actions(a, text);
  await a.getByRole('button', { name: 'Melden' }).click();
  await a.getByRole('dialog').getByRole('radio').first().click();
  // Blocking is offered by default; without it, the message can only vanish through the team.
  await a.getByLabel('Diese Person zusätzlich blockieren').uncheck();
  await a.getByRole('button', { name: 'Meldung senden' }).click();

  // A moderator sees the areas of the role, nothing else, also not by address.
  await mod.goto('./#/council/cases');
  await expect(mod.locator('.case-row').filter({ hasText: bn })).toBeVisible();
  for (const name of ['Räume', 'Einladungen', 'Betrieb', 'Widersprüche']) await expect(mod.locator('.council-tabs').getByText(name, { exact: true })).toHaveCount(0);
  await mod.goto('./#/council/ops');
  await expect(mod.locator('.ops, .fault')).toHaveCount(0);
  await mod.goto('./#/council/cases');
  await mod.locator('.case-row').filter({ hasText: bn }).click();
  const sheet = mod.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Übernehmen' }).click();
  // Suspending is for senior roles.
  await expect(sheet.getByRole('button', { name: 'Schreibpause' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Account sperren' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Schreibpause' }).click();
  await sheet.getByLabel('Dauer').selectOption('24');
  await sheet.getByLabel(/Gemeldete Nachricht zusätzlich/).check();
  const finish = sheet.getByRole('button', { name: /und abschließen/ });
  await expect(finish).toBeDisabled();
  await sheet.getByLabel(/Begründung/).fill('Beleidigung im Global Chat');
  const { violations } = await new AxeBuilder({ page: mod }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  await finish.click();
  await expect(sheet.getByText(/^Abgeschlossen:/)).toBeVisible();

  // Both sides hear about it; the message is gone and writing is not possible.
  await expect(row(a, text)).toHaveCount(0);
  await a.goto('./#/notices');
  await expect(a.locator('.notice').filter({ hasText: /Meldung/ }).first()).toBeVisible();
  await b.goto('./#/notices');
  await expect(b.locator('.notice').filter({ hasText: 'Schreibpause: Beleidigung im Global Chat' })).toBeVisible();
  await b.goto('./#/global');
  await expect(b.getByPlaceholder(/^Schreibpause bis/).first()).toBeDisabled();

  // Objection, decided by somebody else: the person can write again without signing in anew.
  await b.goto('./#/profile');
  await b.getByRole('button', { name: 'Widerspruch einlegen' }).click();
  await b.getByLabel('Was sollen wir noch einmal prüfen?').fill('Der Satz war ein Zitat aus einem Film.');
  await b.getByRole('button', { name: 'Widerspruch senden' }).click();
  await admin.goto('./#/council/appeals');
  const objection = admin.locator('.sanction').filter({ hasText: bn });
  await expect(objection).toContainText('Zitat aus einem Film');
  await objection.getByRole('button', { name: 'Maßnahme aufheben' }).click();
  await admin.getByLabel(/Begründung/).fill('Das Zitat ist belegt');
  await admin.getByRole('button', { name: 'Antwort senden' }).click();
  await expect(objection).toHaveCount(0);
  await b.goto('./#/global');
  await send(b, `Danke, sagt ${bn}`);
  await a.goto('./#/global');
  await expect(row(a, `Danke, sagt ${bn}`)).toBeVisible();
});
