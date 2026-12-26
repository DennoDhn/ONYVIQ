import { expect, test, type Browser } from '@playwright/test';
import { actions, person, row, send, uniqueNick } from './helpers';

test('two people talk in the global chat: send, reply, react, edit, delete, search', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Anker'), uniqueNick('Birke')];
  const a = await person(browser, an);
  const b = await person(browser, bn);

  await send(a, `Moin zusammen von ${an}`);
  await expect(row(b, `Moin zusammen von ${an}`)).toBeVisible();

  await actions(b, `Moin zusammen von ${an}`);
  await b.getByRole('dialog').getByRole('button', { name: 'Antworten' }).click();
  await send(b, `Hallo @${an}, willkommen`);
  await expect(row(a, 'willkommen')).toContainText(bn);

  await actions(a, `Hallo @${an}`);
  await a.locator('.react-row button').first().click();
  await expect(row(b, `Hallo @${an}`).locator('.reaction, .reactions button').first()).toBeVisible();

  await actions(a, `Moin zusammen von ${an}`);
  await a.getByRole('dialog').getByRole('button', { name: 'Bearbeiten' }).click();
  await send(a, `Guten Abend von ${an}`);
  await expect(row(b, `Guten Abend von ${an}`)).toContainText('bearbeitet');

  await b.getByRole('button', { name: /Suche/ }).first().click();
  await b.getByRole('searchbox', { name: 'Im Verlauf suchen' }).fill(`Abend von ${an}`);
  await expect(b.getByRole('dialog').getByRole('button').filter({ hasText: `Guten Abend von ${an}` })).toBeVisible();
  await b.keyboard.press('Escape');

  await actions(a, `Guten Abend von ${an}`);
  await a.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await a.getByRole('button', { name: /löschen/i }).last().click();
  await expect(b.locator('.mlist').getByText(`Guten Abend von ${an}`)).toHaveCount(0);

  // Everything is still there after a reload: it comes from the server.
  await b.reload();
  await expect(row(b, `Hallo @${an}, willkommen`)).toBeVisible();
});

test('messages written offline are sent once, and missed ones arrive', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Celle'), uniqueNick('Delta')];
  const a = await person(browser, an);
  const b = await person(browser, bn);
  await a.context().setOffline(true);
  await expect(a.getByText(/^Offline\./)).toBeVisible();
  await send(a, `offline geschrieben ${an}`);
  await expect(row(a, `offline geschrieben ${an}`)).toContainText('Wird gesendet, sobald');
  await send(b, `verpasst ${bn}`);
  await expect(b.locator('.mlist').getByText(`offline geschrieben ${an}`)).toHaveCount(0);
  await a.context().setOffline(false);
  await expect(row(a, `verpasst ${bn}`)).toBeVisible({ timeout: 20_000 });
  await expect(row(b, `offline geschrieben ${an}`)).toBeVisible({ timeout: 20_000 });
  await expect(b.locator('.mlist').getByText(`offline geschrieben ${an}`)).toHaveCount(1);
  await expect(a.getByText(/^Offline\./)).toHaveCount(0);
});

/** Two people, one of them just cut off. */
async function cutOff(browser: Browser) {
  const [a, bn] = [await person(browser, uniqueNick('Falke')), uniqueNick('Ginster')];
  const b = await person(browser, bn);
  await a.context().setOffline(true);
  await expect(a.getByText(/^Offline\./)).toBeVisible();
  return { a, b, bn };
}
const CHANGES = /channels\/global\/changes/;

test('a refused answer after a lost connection leaves no gap, even when nobody writes any more', async ({ browser }) => {
  const { a, b, bn } = await cutOff(browser);
  const stored = b.waitForResponse((r) => r.url().endsWith('/api/messages') && r.ok());
  await send(b, `Lücke ${bn}`);
  await stored;
  await b.waitForTimeout(500);
  let asked = 0;
  await a.route(CHANGES, (route) => (asked++ ? route.continue() : route.fulfill({ status: 503, json: { error: 'busy', message: 'Gleich wieder da.' } })));
  await a.context().setOffline(false);
  await expect(row(a, `Lücke ${bn}`)).toBeVisible({ timeout: 20_000 });
  expect(asked).toBeGreaterThan(1);
});

test('far behind, the newest page does not hide what arrives while it is on its way', async ({ browser }) => {
  const { a, b, bn } = await cutOff(browser);
  let answered = false;
  let asked = 0;
  await a.route(CHANGES, async (route) => {
    if (asked++) return route.continue();
    const page = await (await route.fetch({ url: route.request().url().replace(/changes.*/, 'messages') })).json();
    await send(b, `mittendrin ${bn}`);
    await expect(row(a, `mittendrin ${bn}`)).toBeVisible();
    await route.fulfill({ json: { ...page, reset: true } });
    answered = true;
  });
  await a.context().setOffline(false);
  await expect.poll(() => answered, { timeout: 20_000 }).toBe(true);
  await a.waitForTimeout(3000);
  await expect(row(a, `mittendrin ${bn}`)).toBeVisible();
});
