import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { chromium, expect, test as base, type Browser, type Page } from '@playwright/test';
import { totp } from '../../server/src/crypto';

export const PASSWORD = 'kupfer-regen-tasse';
interface Env {
  env: Record<string, string>;
  ownerUrl: string;
  pid: number;
}
/** tests/launch has a server of its own (playwright.launch.config.ts). */
const own = process.env.E2E === 'launch';
export const MAILBOX = `http://127.0.0.1:${own ? 4191 : 4181}`;
export const liveEnv = () => JSON.parse(readFileSync(`node_modules/.tmp/${own ? 'launch' : 'e2e'}/env.json`, 'utf8')) as Env;
export const cli = (args: string[], input?: string) => execFileSync(process.execPath, ['dist-server/cli.mjs', ...args], { env: liveEnv().env, input, encoding: 'utf8' }).trim();
export const code = (secret: string, at = Date.now()) => totp(secret, Math.floor(at / 30_000));

let desk: Promise<Browser> | undefined;

/** The people of the test before leave first: their pages would go on working, and a report would show one of them. */
export const test = base.extend<{ room: void }>({
  room: [
    async ({ browser }, use) => {
      const left = [...browser.contexts(), ...((await desk)?.contexts() ?? [])];
      await Promise.all(left.map((c) => c.close()));
      await use();
    },
    { auto: true },
  ],
});
let n = 0;
export const uniqueNick = (base: string) => `${base}${process.pid % 1000}${n++}`;

/** An independent person: own browser context, own cookies, own network address. */
export async function newPerson(browser: Browser, size?: { width: number; height: number }): Promise<Page> {
  const ip = `10.${[...randomBytes(3)].join('.')}`;
  const ctx = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ip }, serviceWorkers: 'block', ...(size ? { viewport: size, isMobile: false, hasTouch: false } : {}) });
  return ctx.newPage();
}

export const newInvite = () => cli(['invite', '--uses', '1', '--label', 'E2E']);

/** Signs up through an invitation link and closes the first steps. */
export async function register(page: Page, nick: string, { welcome = false } = {}, base = './') {
  await page.goto(`${base}#/join/${newInvite()}`);
  await expect(page.getByText('Der Code ist gültig.')).toBeVisible();
  await page.getByLabel('Nickname').fill(nick);
  await page.getByLabel('E-Mail-Adresse').fill(`${nick.toLowerCase()}@example.org`);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByLabel('Geburtsdatum').fill('1990-05-04');
  await page.getByRole('checkbox', { name: /mindestens 18 Jahre/ }).check();
  await page.getByRole('checkbox', { name: /Nutzungsbedingungen/ }).check();
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.getByRole('dialog', { name: `Willkommen, ${nick}` })).toBeVisible();
  if (welcome) return;
  // "Zum Chat": the first steps before 0.9, met by the update tests.
  await page.getByRole('button', { name: /^(Überspringen|Zum Chat)$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.composer__input').first()).toBeVisible();
}

export async function person(browser: Browser, nick: string) {
  const page = await newPerson(browser);
  await register(page, nick);
  return page;
}

/** A person with a team role and a passkey as second factor. The role is set directly in the test database. */
export async function team(browser: Browser, nick: string, role: string) {
  // Only Chromium has a simulated authenticator. In the other engines the members are tested, the team works beside them.
  const page = await newPerson(browser.browserType().name() === 'chromium' ? browser : await (desk ??= chromium.launch()), { width: 1280, height: 900 });
  const device = await virtualDevice(page);
  await register(page, nick);
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  const { rows } = await db.query('update users set role_checked_at = now() where email_key = $1 returning id', [`${nick.toLowerCase()}@example.org`]);
  await db.query('insert into role_grants (user_id, role) values ($1, $2)', [rows[0].id, role]);
  await db.end();
  await addPasskey(page, 'Teamgerät');
  await page.reload();
  await expect(page.locator('#sec-account, .identity').first()).toBeVisible();
  return { page, device };
}

/** Chromium's own simulated authenticator: real browser code, no finger needed. */
export async function virtualDevice(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { cdp, authenticatorId, keys: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials };
}

export async function addPasskey(page: Page, label: string) {
  await page.goto('./#/profile');
  await page.getByRole('button', { name: 'Passkeys' }).click();
  await page.getByRole('button', { name: 'Passkey einrichten' }).click();
  await page.getByLabel('Name des Geräts').fill(label);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page.getByRole('dialog').getByText(label)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
}

export async function send(page: Page, text: string) {
  await page.locator('.composer__input').first().fill(text);
  await page.getByRole('button', { name: /^(Senden|Änderung speichern)$/ }).first().click();
}

/** The mails the server handed to the stand-in for Resend. */
interface Mail {
  id: string;
  to: string[];
  from: string;
  subject: string;
  text: string;
  html: string;
}
export async function mailTo(address: string, subject: RegExp): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(async () => (found = ((await (await fetch(`${MAILBOX}/sent`)).json()) as Mail[]).filter((m) => m.to.includes(address.toLowerCase()) && subject.test(m.subject)).at(-1)) !== undefined, { timeout: 15_000, message: `mail to ${address}` })
    .toBe(true);
  return found!;
}
export const arrive = async (mail: { from: string; to: string; subject: string; text?: string; html?: string }) =>
  expect((await fetch(`${MAILBOX}/arrive`, { method: 'POST', body: JSON.stringify(mail) })).status).toBe(200);
/** Address of the app from a mail, for the host of this test run. */
export const linkIn = (m: Mail, part: string) => new RegExp(`https?://\\S+?(/#/${part}/[^\\s"<]+)`).exec(m.text)![1]!;

export const row = (page: Page, text: string) => page.locator('[data-id]').filter({ has: page.locator('.msg__text', { hasText: text }) }).last();
export async function actions(page: Page, text: string) {
  await row(page, text).locator('[data-focus]').press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** The guided report once "Melden" was chosen: reason, additions, a look at everything, sent. */
export async function fileReport(page: Page, { also }: { also?: string } = {}) {
  const bot = page.getByRole('dialog', { name: 'Melden' });
  await bot.getByRole('radio').first().check();
  await bot.getByRole('button', { name: 'Weiter' }).click();
  await expect(bot.getByRole('radio', { name: 'Nichts weiter' })).toBeChecked();
  if (also) await bot.getByRole('radio', { name: also }).check();
  await bot.getByRole('button', { name: 'Weiter' }).click();
  await bot.getByRole('button', { name: 'Meldung senden' }).click();
  await expect(bot.getByText('Deine Meldung ist beim Team')).toBeVisible();
  await bot.getByRole('button', { name: 'Fertig' }).click();
}

export async function sql(text: string, values: unknown[] = []) {
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  try {
    return (await db.query(text, values)).rows as Record<string, unknown>[];
  } finally {
    await db.end();
  }
}
/** Somebody who has been here for a while. */
export const older = (nick: string, days = 40) => sql('update users set created_at = now() - make_interval(days => $2) where email_key = $1', [`${nick.toLowerCase()}@example.org`, days]);
