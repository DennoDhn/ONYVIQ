import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Browser, type Page } from '@playwright/test';
import { totp } from '../../server/src/crypto';

export const PASSWORD = 'kupfer-regen-tasse';
interface Env {
  env: Record<string, string>;
  ownerUrl: string;
  pid: number;
}
export const liveEnv = () => JSON.parse(readFileSync('node_modules/.tmp/e2e/env.json', 'utf8')) as Env;
export const cli = (args: string[], input?: string) => execFileSync(process.execPath, ['dist-server/cli.mjs', ...args], { env: liveEnv().env, input, encoding: 'utf8' }).trim();
export const code = (secret: string, at = Date.now()) => totp(secret, Math.floor(at / 30_000));

let n = 0;
export const uniqueNick = (base: string) => `${base}${process.pid % 1000}${n++}`;

/** An independent person: own browser context, own cookies, own network address. */
export async function newPerson(browser: Browser, size?: { width: number; height: number }): Promise<Page> {
  const ip = `10.${[...randomBytes(3)].join('.')}`;
  const ctx = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ip }, serviceWorkers: 'block', ...(size ? { viewport: size, isMobile: false, hasTouch: false } : {}) });
  return ctx.newPage();
}

export async function register(page: Page, nick: string) {
  const invite = cli(['invite', '--uses', '1', '--label', 'E2E']);
  await page.goto('./');
  await page.getByRole('button', { name: 'Mit Einladung registrieren' }).click();
  await page.getByLabel('Einladungscode').fill(invite);
  await page.getByLabel('Nickname').fill(nick);
  await page.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByLabel('Geburtsdatum').fill('1990-05-04');
  await page.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
  await page.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.locator('.composer__input').first()).toBeVisible();
}

export async function person(browser: Browser, nick: string) {
  const page = await newPerson(browser);
  await register(page, nick);
  return page;
}

export async function send(page: Page, text: string) {
  await page.locator('.composer__input').first().fill(text);
  await page.getByRole('button', { name: /^(Senden|Änderung speichern)$/ }).first().click();
}

export const row = (page: Page, text: string) => page.locator('[data-id]').filter({ has: page.locator('.msg__text', { hasText: text }) }).last();
export async function actions(page: Page, text: string) {
  await row(page, text).locator('[data-focus]').press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
}
