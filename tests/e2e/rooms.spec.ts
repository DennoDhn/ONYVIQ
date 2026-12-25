import { expect, test } from '@playwright/test';
import { startAs } from './helpers';

test('the first page names the rooms, leads into them, and does not advertise what is not usable', async ({ page }) => {
  await page.goto('./#/welcome');
  const offer = page.locator('.highlights');
  await expect(offer.getByRole('button', { name: /^Räume/ })).toContainText('Themenwelten');
  await expect(offer.getByRole('button', { name: /Safe Zone|Signal|Minispiele/ })).toHaveCount(0);
  await expect(offer.getByText(/noch nicht nutzbar: Signal, Minispiele, Safe Zone/)).toBeVisible();
  await offer.getByRole('button', { name: /^Räume/ }).click();
  await expect(page).toHaveURL(/#\/rooms/);
  await expect(page.getByRole('heading', { name: 'Themenwelten' })).toBeVisible();
});

test('a theme world shows its rooms and lets you follow a topic', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/rooms');
  await page.locator('.world-card').filter({ hasText: 'Beruf und Bildung' }).click();
  await expect(page).toHaveURL(/#\/rooms\/t-/);
  const world = page.locator('.world');
  await expect(world.locator('.room-item').first()).toBeVisible();
  await world.locator('.topic-list').getByRole('button', { name: /^Folgen/ }).first().click();
  await expect(world.locator('.topic-list').getByRole('button', { name: /^Du folgst/ })).toHaveCount(1);
});

test('search finds rooms and topics, and says when there is nothing', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/rooms');
  const box = page.getByRole('searchbox', { name: 'Räume und Themen suchen' });
  await box.fill('debatte');
  await expect(page.locator('.room-found .room-item').first()).toBeVisible();
  await box.fill('xyzxyz');
  await expect(page.getByText('Nichts gefunden')).toBeVisible();
});

test('a protected room shows a door instead of messages, and takes a request', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/rooms/r-austausch');
  await expect(page.locator('.gate')).toBeVisible();
  await expect(page.locator('.split-detail .mlist')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zugang anfragen' }).click();
  await expect(page.locator('.gate').getByRole('status')).toContainText('wird geprüft');
});

test('a moderated room shows its rules before joining', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/rooms/r-debatte');
  const join = page.getByRole('button', { name: 'Regeln akzeptieren und beitreten' });
  await expect(join).toBeVisible();
  await expect(page.locator('.conv-gate__rules li').first()).toBeVisible();
  await join.click();
  await expect(page.locator('.split-detail .composer__input')).toBeVisible();
});

test('an own room can be applied for', async ({ page }) => {
  await startAs(page, 'Amaro');
  await page.goto('./#/rooms');
  await page.getByRole('button', { name: 'Eigenen Raum beantragen' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name').fill('Brettspielabend');
  await sheet.getByLabel('Worum soll es gehen?').fill('Für alle, die gern würfeln und Karten legen.');
  await sheet.getByRole('button', { name: 'Einreichen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
