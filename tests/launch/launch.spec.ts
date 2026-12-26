import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { linkIn, mailTo, newPerson, PASSWORD, register, send, team, test, uniqueNick } from '../live/helpers';
import { SIZES, sideways } from '../live/sideways';

const REASON = 'Browsertest der Startsteuerung';
const THEMES = ['obsidian', 'saphir', 'platin'] as const;
const wear = (page: Page, theme: string) => page.addInitScript((p) => localStorage.setItem('onyviq.prefs', JSON.stringify(p)), { theme });
async function clean(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}
async function fits(page: Page, where: string) {
  const before = page.viewportSize()!;
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => sideways(page), { message: `${where} ${width} × ${height}` }).toEqual([]);
  }
  await page.setViewportSize(before);
}
async function because(p: Page, action: string) {
  const d = p.getByRole('dialog');
  await d.getByLabel(/Begründung/).fill(REASON);
  await d.getByRole('button', { name: action, exact: true }).click();
  await expect(d).toHaveCount(0);
}
async function confirmCheck(p: Page, label: string) {
  const row = p.locator('.launch-checks li').filter({ hasText: label });
  if (await row.getByRole('button', { name: 'Zurücknehmen' }).count()) return;
  await row.getByRole('button', { name: 'Bestätigen' }).click();
  await because(p, 'Bestätigen');
  await expect(row).toHaveClass(/is-ok/);
}
async function preregister(p: Page, nick: string) {
  await p.goto('./#/welcome/register');
  await p.getByLabel('Nickname').fill(nick);
  await p.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await p.getByLabel('Passwort').fill(PASSWORD);
  await p.getByLabel('Geburtsdatum').fill('1990-05-04');
  await p.getByLabel('Land (freiwillig)').selectOption('DE');
  await p.getByLabel('Bundesland (freiwillig)').selectOption('DE-SH');
  await p.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
  await p.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
  await expect(p.getByRole('checkbox', { name: /Newsletter/ })).not.toBeChecked();
  await p.getByRole('button', { name: 'Kostenlos vorregistrieren' }).click();
  await expect(p.getByRole('heading', { level: 1, name: `Fast geschafft, ${nick}` })).toBeVisible();
}

test('from the closed alpha to the open community', async ({ browser, page }) => {
  test.setTimeout(400_000);
  const owner = (await team(browser, uniqueNick('Chef'), 'owner')).page;
  const tester = await newPerson(browser);
  const testerNick = uniqueNick('Tester');
  await register(tester, testerNick);
  await owner.goto('./#/council/launch');
  await expect(owner.getByText('Für die Vorregistrierung', { exact: true })).toBeVisible();

  await test.step('the presentation can be seen before the form opens', async () => {
    const back = owner.getByRole('button', { name: 'Auf Pre-Release schalten' });
    await back.click();
    await because(owner, 'Umschalten');
    const close = owner.getByRole('button', { name: 'Vorregistrierung schließen' });
    if (await close.count()) {
      await close.click();
      await because(owner, 'Schließen');
    }
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Community/);
    await expect(page.getByText('28. Dezember 2026').first()).toBeVisible();
    await expect(page.getByText('Die Vorregistrierung öffnet in Kürze.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Jetzt vorregistrieren' })).toHaveCount(0);
  });

  await test.step('the form opens after the confirmation of the mail test', async () => {
    await confirmCheck(owner, 'Bestätigungsmail kommt an');
    await owner.getByRole('button', { name: 'Vorregistrierung öffnen' }).click();
    await because(owner, 'Öffnen');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Jetzt vorregistrieren' }).first()).toBeVisible();
    // Loaded pictures, no broken ones.
    await page.locator('.land__tour li').last().scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.land img').evaluateAll((l) => (l as HTMLImageElement[]).filter((i) => i.complete && !i.naturalWidth).length)).toBe(0);
  });

  await test.step('presentation and form are clean in every size and theme', async () => {
    for (const theme of THEMES) {
      await wear(page, theme);
      await page.goto('about:blank');
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('button', { name: 'Jetzt vorregistrieren' }).first()).toBeVisible();
      await fits(page, `${theme} landing`);
      await clean(page, `${theme} landing`);
      await page.goto('./#/welcome/register');
      await expect(page.getByLabel('Nickname')).toBeVisible();
      await fits(page, `${theme} form`);
      await clean(page, `${theme} form`);
    }
  });

  const nick = uniqueNick('Welle');
  await test.step('somebody registers, waits, and sees nothing of the community', async () => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Jetzt vorregistrieren' }).first().click();
    await preregister(page, nick);
    await expect(page.getByText('Das bekommst du zum Start')).toBeVisible();
    await clean(page, 'waiting');
    await fits(page, 'waiting');
    await page.goto('./#/global');
    await page.waitForTimeout(500);
    await expect(page.locator('.composer__input')).toHaveCount(0);
    expect((await page.request.get('/api/channels/global/messages')).status()).toBe(403);
    const mail = await mailTo(`${nick}@example.org`, /Bestätige deine Vorregistrierung/);
    await page.goto(`.${linkIn(mail, 'verify')}`);
    await page.getByRole('button', { name: 'Adresse bestätigen' }).click();
    await expect(page.getByRole('heading', { level: 1, name: `Du bist vorgemerkt, ${nick}` })).toBeVisible();
    await mailTo(`${nick}@example.org`, /vorgemerkt/);
  });

  await test.step('signing in again leads back to the waiting page, own settings work', async () => {
    await page.getByRole('button', { name: 'Abmelden' }).click();
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await page.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
    await page.getByLabel('Passwort').fill(PASSWORD);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByText('Du bist vorgemerkt')).toBeVisible();
    await page.getByLabel('Bundesland').selectOption('DE-MV');
    await page.getByRole('button', { name: 'Region speichern' }).click();
    await expect(page.getByText('Region gespeichert')).toBeVisible();
    await page.getByRole('button', { name: 'Anleitung zeigen' }).click();
    await expect(page.locator('.install')).toBeVisible();
  });

  await test.step('the tester goes on as before', async () => {
    await tester.reload();
    await send(tester, `Weiter geht es ${testerNick}`);
    await expect(tester.locator('.msg__text', { hasText: `Weiter geht es ${testerNick}` })).toBeVisible();
  });

  await test.step('maintenance closes for all but the team', async () => {
    await owner.reload();
    await owner.getByLabel('Text der Wartungsseite').fill('Wir spielen gerade eine neue Version ein.');
    await owner.getByRole('button', { name: 'Wartung einschalten' }).click();
    await because(owner, 'Einschalten');
    await expect(tester.getByRole('heading', { name: 'Wir sind gleich zurück' })).toBeVisible();
    await clean(tester, 'maintenance');
    await owner.getByRole('button', { name: 'Wartung beenden' }).click();
    await because(owner, 'Beenden');
    await tester.reload();
    await expect(tester.locator('.composer__input').first()).toBeVisible();
  });

  await test.step('council pages are clean', async () => {
    await fits(owner, 'council launch');
    await clean(owner, 'council launch');
    for (const tab of ['Kampagne', 'Gründung']) {
      await owner.getByRole('tab', { name: tab }).click();
      await expect(owner.locator('.desk .ops-grid, .desk .blocklist').first()).toBeVisible();
      await clean(owner, tab);
    }
    await expect(owner.getByText(nick)).toBeVisible();
    await owner.getByRole('tab', { name: 'Freigabe' }).click();
  });

  await test.step('the opening lets the waiting in without a reload and gives the rewards', async () => {
    for (const x of ['Moderation ist besetzt', 'Sicherung ist zurückgespielt worden', 'Probelauf auf dem echten Server']) await confirmCheck(owner, x);
    await owner.getByRole('button', { name: 'Community öffnen' }).click();
    await because(owner, 'Umschalten');
    // What coming back to the tab does.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByRole('dialog', { name: `Willkommen, ${nick}` })).toBeVisible();
    await page.getByRole('button', { name: 'Überspringen' }).click();
    await send(page, `Angekommen ${nick}`);
    await expect(tester.locator('.msg__text', { hasText: `Angekommen ${nick}` })).toBeVisible();
    await mailTo(`${nick}@example.org`, /ONYVIQ ist offen/);
    await page.goto('./#/fortschritt/aussehen');
    await page.getByRole('radio', { name: 'Gründung' }).click();
    await page.getByRole('radio', { name: 'Morgenlicht' }).click();
    await page.getByRole('button', { name: 'Gründungsmitglied', exact: true }).click();
    await page.getByRole('button', { name: /speichern|übernehmen/i }).click();
    await clean(page, 'looks');
    await tester.goto('./#/fortschritt/aussehen');
    await expect(tester.getByRole('radio', { name: 'Horizont' })).toBeVisible();
    await expect(tester.getByRole('radio', { name: 'Gründung' })).toHaveCount(0);
  });
});
