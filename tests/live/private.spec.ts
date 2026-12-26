import { expect } from '@playwright/test';
import { person, row, send, test, uniqueNick } from './helpers';

test('private messages need consent, and a block ends them', async ({ browser }) => {
  const [an, bn] = [uniqueNick('Fjord'), uniqueNick('Ginster')];
  const a = await person(browser, an);
  const b = await person(browser, bn);
  await send(b, `Hier bin ich, ${bn}`);
  await row(a, `Hier bin ich, ${bn}`).getByRole('button', { name: bn }).first().click();
  await a.getByRole('button', { name: /anfrag|schreiben/i }).first().click();
  const note = a.getByRole('dialog').locator('textarea, input').first();
  if (await note.isVisible()) await note.fill('Hallo, magst du schreiben?');
  await a.getByRole('dialog').getByRole('button', { name: /senden/i }).last().click();

  await b.goto('./#/private');
  await b.getByRole('radio', { name: /Anfragen/ }).click();
  await b.getByRole('button', { name: new RegExp(an) }).first().click();
  await b.getByRole('button', { name: 'Annehmen' }).click();
  await send(b, 'Gerne!');
  await a.goto('./#/private');
  await a.locator('.conv-item').filter({ hasText: bn }).click();
  await expect(row(a, 'Gerne!')).toBeVisible();
  await send(a, 'Schön.');
  await expect(row(b, 'Schön.')).toBeVisible();
  await expect(row(a, 'Schön.').getByText('Gelesen')).toHaveCount(1);

  await b.getByRole('button', { name: 'Gesprächsoptionen' }).first().click();
  await b.getByRole('button', { name: 'Blockieren' }).click();
  await expect(a.getByText(/beendet/).first()).toBeVisible();
  await expect(a.locator('.composer__input')).toHaveCount(0);
});
