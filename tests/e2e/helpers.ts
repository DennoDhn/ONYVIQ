import { expect, type Page } from '@playwright/test';

export type PersonaName = 'Amaro' | 'Selin.Nord' | 'Edda' | 'Jonte';

/** Fresh start: clears demo storage, opens the welcome screen and starts as a demo persona. */
export async function startAs(page: Page, persona: PersonaName) {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto('./#/welcome');
  await page.reload();
  await page.getByRole('button', { name: new RegExp(`^${persona.replace('.', '\\.')}\\b`) }).first().click();
  await expect(page.locator('.composer__input').first()).toBeVisible();
}

export function composer(page: Page) {
  return page.locator('.composer__input').first();
}

export async function send(page: Page, text: string) {
  const input = composer(page);
  await input.click();
  await input.fill(text);
  await page.getByRole('button', { name: /^(Senden|Änderung speichern)$/ }).first().click();
}

/** The message row (own or foreign) whose text contains `text`. */
export function messageWith(page: Page, text: string) {
  return page.locator('[data-id]').filter({ hasText: text }).last();
}

export async function openActions(page: Page, text: string) {
  const row = messageWith(page, text);
  await row.scrollIntoViewIfNeeded();
  await row.locator('.msg__text').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
