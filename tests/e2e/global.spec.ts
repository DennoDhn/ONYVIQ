import { expect, test } from '@playwright/test';
import { composer, messageWith, openActions, send, startAs } from './helpers';

test.describe('Global Chat', () => {
  test('an aborted deletion does not carry over to the next message', async ({ page }) => {
    await startAs(page, 'Amaro');
    for (const t of ['Bleibt eins', 'Bleibt zwei']) await send(page, t);
    await openActions(page, 'Bleibt eins');
    await page.getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByText('Nachricht für alle löschen?')).toBeVisible();
    await page.keyboard.press('Escape');
    await openActions(page, 'Bleibt zwei');
    await expect(page.getByText('Nachricht für alle löschen?')).toHaveCount(0);
  });

  test('sends, replies, reacts, edits and deletes own messages', async ({ page }) => {
    await startAs(page, 'Amaro');
    await expect(page.getByRole('heading', { name: 'Global' }).first()).toBeVisible();

    // Global Chat is text + emoji only: no image attachment control.
    await expect(page.getByRole('button', { name: 'Demo-Bild anhängen' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Emoji einfügen' }).first()).toBeVisible();

    await send(page, 'E2E Testnachricht eins');
    const mine = messageWith(page, 'E2E Testnachricht eins');
    await expect(mine).toBeVisible();
    await expect(composer(page)).toHaveValue('');

    // React via the action sheet.
    await openActions(page, 'E2E Testnachricht eins');
    await page.getByRole('dialog').getByRole('button', { name: /Respekt/ }).click();
    await expect(mine.getByRole('button', { name: /Respekt: 1, auch von dir/ })).toBeVisible();

    // Reply.
    await openActions(page, 'E2E Testnachricht eins');
    await page.getByRole('dialog').getByRole('button', { name: 'Antworten' }).click();
    await send(page, 'E2E Antwort zwei');
    const reply = messageWith(page, 'E2E Antwort zwei');
    await expect(reply).toBeVisible();
    await expect(reply.getByRole('button', { name: /Antwort auf .*E2E Testnachricht eins/ })).toBeVisible();

    // Edit.
    await openActions(page, 'E2E Antwort zwei');
    await page.getByRole('dialog').getByRole('button', { name: 'Bearbeiten' }).click();
    await composer(page).fill('E2E Antwort geändert');
    await page.getByRole('button', { name: 'Änderung speichern' }).click();
    const edited = messageWith(page, 'E2E Antwort geändert');
    await expect(edited).toContainText('bearbeitet');

    // Delete with confirmation.
    await openActions(page, 'E2E Antwort geändert');
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen', exact: true }).click();
    await expect(page.getByText('E2E Antwort geändert')).toHaveCount(0);
  });

  test('search finds a message and jumps to it; saving is private', async ({ page }) => {
    await startAs(page, 'Amaro');
    await send(page, 'Suchziel Leuchtturm');
    await openActions(page, 'Suchziel Leuchtturm');
    await page.getByRole('dialog').getByRole('button', { name: 'Privat speichern' }).click();

    await page.getByRole('button', { name: 'Suchen' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Im geladenen Verlauf suchen').fill('Leuchtturm');
    await dialog.getByRole('button', { name: /Suchziel Leuchtturm/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(messageWith(page, 'Suchziel Leuchtturm')).toBeInViewport();

    await page.getByRole('button', { name: 'Suchen' }).first().click();
    await page.getByRole('dialog').getByRole('tab', { name: /Gespeichert/ }).click();
    await expect(page.getByRole('dialog').getByText('Suchziel Leuchtturm')).toBeVisible();
  });

  test('interest filter shows an active indicator and can be reset', async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.getByRole('button', { name: /^Filter/ }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('switch', { name: 'Nur an mich' }).click();
    await dialog.getByRole('button', { name: 'Fertig' }).first().click();
    await expect(page.getByRole('button', { name: /Filter \(1 aktiv\)/ }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Filter zurücksetzen' }).first().click();
    await expect(page.getByRole('button', { name: /Filter \(1 aktiv\)/ })).toHaveCount(0);
  });

  test('density setting changes the message layout', async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.goto('./#/profile');
    await page.getByRole('radio', { name: 'Compact' }).first().click();
    await page.goto('./#/global');
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
    await expect(page.locator('.msg__line').first()).toBeVisible();
  });

  test('deep link and reload keep the session', async ({ page }) => {
    await startAs(page, 'Amaro');
    await page.goto('./#/rooms');
    await page.reload();
    await expect(page.getByRole('heading', { name: /Räume/ }).first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/#\/global/);
  });
});
