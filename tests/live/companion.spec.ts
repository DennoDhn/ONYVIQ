import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { actions, fileReport, older, person, row, send, sql, team, test, uniqueNick } from './helpers';

/** ModBOT, recognition, Mein ONYVIQ, traffic, dates and market: with several people at the same time. */

const input = (p: Page) => p.locator('.composer__input').first();
const bot = (p: Page) => p.locator('.bot');
const sound = async (p: Page, what: string) => {
  // Half faded in, everything has too little contrast.
  await p.locator(what).first().evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).filter((x) => x.effect?.getTiming().iterations !== Infinity).map((x) => x.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page: p }).include(what).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
};
const noSideways = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('what is typed for ModBOT stays with the person, while the chat runs on and the draft waits', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Bucht'), uniqueNick('Riff')];
  const [a, b] = await Promise.all([person(browser, an), person(browser, bn)]);
  const sent: string[] = [];
  a.on('websocket', (ws) => ws.on('framesent', (f) => sent.push(String(f.payload))));
  a.on('request', (r) => r.method() !== 'GET' && sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await a.reload();
  await expect(input(a)).toBeVisible();

  // The overview opens with the slash; keys choose, and Enter never sends the text.
  await input(a).fill('/');
  await expect(a.getByRole('listbox', { name: 'Befehle von ModBOT' }).getByRole('option').first()).toBeVisible();
  await input(a).fill('/hilfe Wie lösche ich mein Konto?');
  await input(a).press('Enter');
  await expect(bot(a)).toContainText('Konto löschen');
  await expect(bot(a)).toContainText('Nur für dich sichtbar');
  await expect(input(a)).toHaveValue('');
  await sound(a, '.bot');
  await noSideways(a);

  // The conversation continues behind it.
  const live = `Weiter geht es, ${uniqueNick('Satz')}`;
  await send(b, live);
  await expect(row(a, live)).toBeAttached();

  // Also with the button, whatever is spelled in front of the text.
  await a.getByRole('button', { name: 'ModBOT schließen' }).click();
  await input(a).fill(`/melden ${bn}`);
  await a.getByRole('button', { name: 'Senden' }).click();
  await expect(bot(a)).toContainText(`${bn} melden`);
  // Made small and opened again: still there.
  await bot(a).getByRole('radio').nth(1).check();
  await bot(a).getByRole('button', { name: 'Verkleinern' }).click();
  await expect(bot(a)).toBeHidden();
  // A draft written meanwhile survives opening and closing.
  await input(a).fill('Ein angefangener Satz');
  await a.getByRole('button', { name: /ModBOT öffnen/ }).last().click();
  await expect(bot(a).getByRole('radio').nth(1)).toBeChecked();
  await bot(a).getByRole('button', { name: 'ModBOT schließen' }).click();
  await expect(input(a)).toHaveValue('Ein angefangener Satz');

  // Nothing of it went anywhere: not into the chat, not to the server.
  await b.reload();
  await expect(row(b, live)).toBeVisible();
  await expect(b.locator('.msg__text', { hasText: /\/(hilfe|melden)|Konto\?/ })).toHaveCount(0);
  expect(sent.filter((x) => /lösche ich|\/hilfe|\/melden|l%C3%B6sche|l\\u00f6sche/.test(x))).toEqual([]);
});

test('a guided report arrives as a case, its state comes back, and quiet time ends as it began', async ({ browser }) => {
  test.setTimeout(120_000);
  const [an, bn] = [uniqueNick('Mole'), uniqueNick('Priel')];
  const [a, b, mod] = await Promise.all([person(browser, an), person(browser, bn), team(browser, uniqueNick('Wache'), 'moderator').then((t) => t.page)]);
  const text = `Etwas Unschönes von ${bn}`;
  await send(b, text);
  await actions(a, text);
  await a.getByRole('button', { name: 'Melden' }).click();
  await fileReport(a, { also: `${bn} stummschalten` });
  await expect(row(a, text)).toHaveCount(0);

  await mod.goto('./#/council/cases');
  await expect(mod.locator('.case-row').filter({ hasText: bn })).toBeVisible();

  await a.locator('.composer__bot').click();
  await bot(a).getByRole('tab', { name: 'Schutz' }).click();
  await bot(a).getByRole('button', { name: /Meine Meldungen/ }).click();
  await expect(bot(a)).toContainText('Eingegangen');
  await bot(a).getByRole('button', { name: 'ModBOT schließen' }).click();

  // Quiet time: starts, is shown, and is over with one tap.
  await input(a).fill('/ruhe');
  await input(a).press('Enter');
  await bot(a).getByRole('switch', { name: 'Reaktionen ausblenden' }).click();
  await bot(a).getByRole('button', { name: 'Ruhemodus starten' }).click();
  await expect(a.getByText('Ruhemodus ist an')).toBeVisible();
  await a.reload();
  await input(a).fill('/ruhe');
  await input(a).press('Enter');
  await expect(bot(a)).toContainText('keine Reaktionen');
  await bot(a).getByRole('button', { name: 'Jetzt beenden' }).click();
  await expect(a.getByText('Alles wieder wie vorher')).toBeVisible();
});

test('hints are for one person, and only people decide what follows', async ({ browser }) => {
  test.setTimeout(120_000);
  const [an, bn] = [uniqueNick('Kliff'), uniqueNick('Boje')];
  const [a, b, mod] = await Promise.all([person(browser, an), person(browser, bn), team(browser, uniqueNick('Lotse'), 'moderator').then((t) => t.page)]);
  const text = `Ich weiß wo du wohnst, ${bn}`;
  await send(a, text);
  await expect(a.locator('.bot-hint')).toBeVisible();
  await expect(row(b, text)).toBeVisible();
  await expect(b.locator('.bot-hint')).toHaveCount(0);

  await mod.goto('./#/council/modbot');
  const hint = mod.locator('.entry').filter({ hasText: an });
  await expect(hint).toContainText('Mögliche Drohung');
  await sound(mod, '.council-body');
  await hint.getByRole('button', { name: 'Als Fall prüfen' }).click();
  await mod.getByLabel(/Begründung/).fill('Bitte im Zusammenhang ansehen');
  await mod.getByRole('button', { name: 'Fall anlegen' }).click();
  await expect(mod.getByText(/Fall \d+ angelegt/)).toBeVisible();
  // No measure came from the machine: the person can go on writing.
  await send(a, `Entschuldige, ${bn}`);
  await expect(row(b, `Entschuldige, ${bn}`)).toBeVisible();
});

test('Mein ONYVIQ, recognition and looks belong to the account and show on every device', async ({ browser }) => {
  test.setTimeout(120_000);
  const [an, bn] = [uniqueNick('Dünen'), uniqueNick('Kahn')];
  const [a, b, boss] = await Promise.all([person(browser, an), person(browser, bn), team(browser, uniqueNick('Rat'), 'administrator').then((t) => t.page)]);
  await a.goto('./#/mein');
  await expect(a.getByRole('heading', { name: 'Global Chat' })).toBeVisible();
  await expect(a.getByRole('heading', { name: 'Anzeigen' })).toHaveCount(0);
  await sound(a, 'main');
  await a.getByRole('button', { name: 'Mein ONYVIQ anpassen' }).click();
  await a.getByRole('button', { name: 'Private Nachrichten ausblenden' }).click();
  await a.getByRole('button', { name: 'Fortschritt einblenden' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await expect(a.getByRole('heading', { name: 'Private Nachrichten' })).toHaveCount(0);
  await expect(a.getByRole('heading', { name: 'Fortschritt' })).toBeVisible();
  const other = await a.context().newPage();
  await other.goto('./#/mein');
  await expect(other.getByRole('heading', { name: 'Fortschritt' })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Private Nachrichten' })).toHaveCount(0);

  // The team gives an award; the person decides whether it shows.
  await boss.goto('./#/council/identity');
  await boss.getByRole('button', { name: 'Neue Auszeichnung' }).click();
  const award = uniqueNick('Brücke ');
  await boss.getByLabel('Art').selectOption('title');
  await boss.getByLabel('Name', { exact: true }).fill(award);
  await boss.getByLabel('Wie man sie bekommt').fill('Bringt Menschen zusammen');
  await boss.getByRole('button', { name: 'Weiter' }).click();
  await boss.getByLabel(/Begründung/).fill('Neu für die Community');
  await boss.getByRole('button', { name: 'Speichern' }).click();
  await expect(boss.locator('.line').filter({ hasText: award })).toBeVisible();
  await boss.goto('./#/council/accounts');
  await boss.getByPlaceholder('Nickname').fill(an);
  await boss.locator('.case-row').filter({ hasText: an }).click();
  await boss.getByRole('button', { name: 'Auszeichnung vergeben' }).click();
  await boss.getByRole('combobox', { name: 'Auszeichnung' }).selectOption({ label: `${award} (Titel)` });
  await boss.getByLabel(/Begründung/).fill('Hat viele Leute begrüßt');
  await boss.getByRole('button', { name: 'Vergeben', exact: true }).click();
  await expect(boss.getByRole('button', { name: `${award} zurücknehmen` })).toBeVisible();

  await a.goto('./#/fortschritt/auszeichnungen');
  await expect(a.getByText('Hat viele Leute begrüßt')).toBeVisible();
  await a.goto('./#/fortschritt/aussehen');
  await a.getByRole('button', { name: award }).click();
  await a.getByRole('radio', { name: 'Sand', exact: true }).click();
  await expect(a.getByRole('radio', { name: /^Polarstern/ })).toHaveAttribute('aria-disabled', 'true');
  await sound(a, 'main');
  await a.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(a.getByRole('button', { name: 'Übernommen' })).toBeVisible();
  await a.goto('./#/global');
  const text = `Hallo von ${an}`;
  await send(a, text);
  await actions(b, text);
  await b.getByRole('button', { name: 'Profil ansehen' }).click();
  await expect(b.getByRole('dialog').getByText(award)).toBeVisible();
});

test('traffic, dates and market: from the first word to the look of the team', async ({ browser }) => {
  test.setTimeout(150_000);
  const [an, bn] = [uniqueNick('Anker'), uniqueNick('Mast')];
  const [a, b, boss] = await Promise.all([person(browser, an), person(browser, bn), team(browser, uniqueNick('Kontor'), 'administrator').then((t) => t.page)]);
  await Promise.all([older(an), older(bn)]);
  await sql(`insert into user_regions (user_id, country, region) select id, 'DE', 'DE-SH' from users where email_key = any($1)`, [[an, bn].map((n) => `${n.toLowerCase()}@example.org`)]);

  const place = `B76, Abfahrt ${uniqueNick('Nord')}`;
  await b.goto('./#/verkehr');
  await a.goto('./#/verkehr');
  await a.getByRole('button', { name: 'Melden', exact: true }).first().click();
  await a.getByLabel('Wo?').fill(place);
  await a.getByRole('dialog').getByRole('button', { name: 'Melden', exact: true }).click();
  const report = b.locator('.entry').filter({ hasText: place });
  await expect(report).toBeVisible({ timeout: 15_000 });
  await report.getByRole('button', { name: 'Stimmt noch' }).click();
  await expect(report.getByRole('button', { name: 'Stimmt noch' })).toHaveAttribute('aria-pressed', 'true');
  await sound(b, 'main');

  const walk = uniqueNick('Spaziergang ');
  await a.goto('./#/termine');
  await a.getByRole('button', { name: 'Vorschlagen' }).click();
  const form = a.getByRole('dialog');
  await form.getByRole('combobox').first().selectOption('community');
  await form.getByLabel('Titel').fill(walk);
  const start = new Date(Date.now() + 26 * 3_600_000);
  await form.getByLabel('Beginn').fill(new Date(start.getTime() - start.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await form.getByLabel('Ort', { exact: true }).fill('Kiellinie, Kiel');
  await form.getByRole('button', { name: 'Vorschlagen' }).click();
  await expect(a.locator('.entry').filter({ hasText: walk })).toBeVisible();
  await b.goto('./#/termine');
  await expect(b.locator('.entry').filter({ hasText: walk })).toHaveCount(0);
  await boss.goto('./#/council/events');
  await boss.locator('.entry').filter({ hasText: walk }).getByRole('button', { name: 'Freigeben' }).click();
  await boss.getByLabel(/Begründung/).fill('Öffentlicher Ort, passt');
  await boss.getByRole('dialog').getByRole('button', { name: 'Freigeben' }).click();
  const date = b.locator('.entry').filter({ hasText: walk });
  await expect(date).toBeVisible({ timeout: 15_000 });
  await date.getByRole('button', { name: 'Zusagen' }).click();
  await expect(date.getByRole('button', { name: 'Dabei' })).toHaveAttribute('aria-pressed', 'true');

  const thing = uniqueNick('Laterne ');
  await a.goto('./#/markt');
  await a.getByRole('button', { name: 'Eintragen' }).click();
  const offer = a.getByRole('dialog');
  await offer.getByLabel('Kategorie').selectOption({ index: 1 });
  await offer.getByLabel('Titel').fill(thing);
  await offer.getByLabel('Beschreibung').fill('Aus Messing, funktioniert und ist geputzt.');
  await offer.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await boss.goto('./#/council/market');
  await boss.locator('.entry').filter({ hasText: thing }).getByRole('button', { name: 'Veröffentlichen' }).click();
  await b.goto('./#/markt');
  await expect(b.locator('.entry').filter({ hasText: thing })).toBeVisible();
  await sound(b, 'main');
  // None of it is announced in the chat.
  await b.goto('./#/global');
  await expect(b.locator('.mlist')).not.toContainText(thing);
});

test('on a small and on a wide screen, upright and sideways, nothing sticks out', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await person(browser, uniqueNick('Pegel'));
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1024, height: 768 }]) {
    await p.setViewportSize(size);
    for (const path of ['mein', 'fortschritt', 'fortschritt/aussehen', 'verkehr', 'termine', 'markt', 'rooms']) {
      await p.goto(`./#/${path}`);
      await p.waitForTimeout(250);
      await noSideways(p);
    }
    await p.goto('./#/global');
    await p.locator('.composer__bot').click();
    await expect(bot(p)).toBeVisible();
    await noSideways(p);
    await bot(p).evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished)));
    const box = (await bot(p).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
    await bot(p).getByRole('button', { name: 'ModBOT schließen' }).click();
  }
  // The switch above a long list of rooms keeps its height.
  await p.setViewportSize({ width: 390, height: 600 });
  await p.goto('./#/rooms');
  expect((await p.getByRole('radiogroup', { name: 'Ansicht' }).boundingBox())!.height).toBeGreaterThan(34);
  await expect(p.getByRole('radio', { name: 'Favoriten' })).toBeInViewport();
});
