import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import * as webpush from 'web-push';
import { isWeakPassword, PASSWORD_MIN } from '../../src/domain/registration';
import { LEGAL_CSS, legalBody, legalHtml, legalProblems } from '../../src/domain/legalPage';
import { validateNick } from '../../src/domain/text';
import { emailKey, insertAccount } from './account';
import { audit } from './audit';
import { loadConfig } from './config';
import { createInvite } from './council';
import { hashPassword, Keys } from './crypto';
import { Db } from './db';
import { holdWaiting } from './launch';
import { migrate } from './migrate';
import { reapplyErasures } from './privacy';

const LEGAL = [['impressum', 'Impressum'], ['datenschutz', 'Datenschutzerklärung'], ['nutzungsbedingungen', 'Nutzungsbedingungen']] as const;
const HELP = `ONYVIQ-Verwaltung

  migrate                                 Datenbankstruktur aktualisieren (MIGRATE_DATABASE_URL)
  create-owner --email <a> --nick <n>     Erstes Owner-Konto anlegen (fragt nach dem Passwort)
  invite [--uses 1] [--days 14] [--label] Einladungscode erzeugen
  set-password --email <a>                Passwort neu setzen und alle Sitzungen beenden
  reset-2fa --email <a>                   Zweiten Faktor und Passkeys entfernen (verlorenes Gerät)
  reapply-erasures                        Nach einer Wiederherstellung: Kontolöschungen erneut ausführen
  hold-waiting                            Vor einem Rückfall auf 0.10 oder älter: Wartende Konten sperren
  legal <von> <nach>                      Fertige Rechtstexte (Markdown) in Seiten umwandeln
  check-config                            Konfiguration prüfen
  vapid                                   Schlüsselpaar für Push-Nachrichten erzeugen`;

const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const need = (name: string) => flag(name) ?? stop(`--${name} fehlt`);
function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Read from the terminal or a pipe, never from the command line (visible in the process list). */
async function askPassword(context: string[]): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
  const value = await new Promise<string>((res) => {
    rl.question(`Passwort (mindestens ${PASSWORD_MIN} Zeichen): `, res);
    if (process.stdin.isTTY) (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
  });
  rl.close();
  process.stderr.write('\n');
  if (value.length < PASSWORD_MIN || isWeakPassword(value, context)) stop('Dieses Passwort ist zu kurz oder zu leicht zu erraten.');
  return value;
}

async function withDb<T>(fn: (db: Db, cfg: ReturnType<typeof loadConfig>) => Promise<T>) {
  const cfg = loadConfig();
  const db = new Db(cfg.DATABASE_URL, 2);
  try {
    return await fn(db, cfg);
  } finally {
    await db.close();
  }
}

const userByMail = async (db: Db, email: string) => (await db.one(`select id, email from users where email_key = $1 and status <> 'deleted'`, [emailKey(email)])) ?? stop('Kein Konto mit dieser Adresse.');

async function run() {
  switch (command) {
    case 'migrate': {
      const url = process.env.MIGRATE_DATABASE_URL ?? stop('MIGRATE_DATABASE_URL fehlt');
      const done = await migrate(url, process.env.MIGRATIONS_DIR ?? join(import.meta.dirname, 'migrations'), { appRole: process.env.APP_DB_ROLE, log: console.log });
      return console.log(done.length ? `${done.length} Migration(en) angewendet.` : 'Datenbank ist aktuell.');
    }
    case 'legal': {
      const [from = '', to = ''] = rest;
      let bad = false;
      const pages = LEGAL.map(([slug, title]) => {
        const file = readdirSync(from).find((f) => f.includes(slug) && f.endsWith('.md')) ?? stop(`In ${from} fehlt eine Datei ${slug}.md`);
        const text = readFileSync(join(from, file), 'utf8');
        for (const p of legalProblems(text)) {
          bad = true;
          console.error(`${file}: ${p}`);
        }
        return [slug, legalHtml(title, legalBody(text))] as const;
      });
      if (bad) stop('Es wurde nichts veröffentlicht.');
      for (const [slug, html] of pages) writeFileSync(join(to, `${slug}.html`), html, { mode: 0o644 });
      writeFileSync(join(to, 'legal.css'), LEGAL_CSS, { mode: 0o644 });
      return console.log('Impressum, Datenschutzerklärung und Nutzungsbedingungen liegen bereit.');
    }
    case 'check-config':
      loadConfig();
      return console.log('Konfiguration in Ordnung.');
    case 'vapid': {
      const k = webpush.generateVAPIDKeys();
      return console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
    }
    case 'create-owner':
      return withDb(async (db, cfg) => {
        const email = need('email');
        const nick = need('nick');
        const issue = validateNick(nick);
        if (issue) stop(`Nickname: ${issue}`);
        if (await db.one(`select 1 from role_grants where role = 'owner' and revoked_at is null`)) stop('Es gibt schon ein Owner-Konto. Weitere Rollen vergibst du im Council.');
        const passwordHash = await hashPassword(await askPassword([email, nick]));
        await db.tx(async (q) => {
          const id = await insertAccount(q, { email, key: emailKey(email), passwordHash, nick, interests: [], terms: cfg.TERMS_VERSION });
          await q.run('update users set role_checked_at = now(), email_verified_at = now() where id = $1', [id]);
          await q.run(`insert into role_grants (user_id, role) values ($1, 'owner')`, [id]);
          await audit(q, null, { permission: 'role.assign', action: 'owner.create', objectType: 'account', objectId: id, reason: 'Ersteinrichtung über die Kommandozeile' });
        });
        console.log('Owner-Konto angelegt. Melde dich an und richte unter Profil → Sicherheit die Zwei-Faktor-Anmeldung ein; erst danach sind die Team-Rechte aktiv.');
      });
    case 'invite':
      return withDb(async (db) => {
        const { code } = await db.tx((q) => createInvite(q, null, flag('label') ?? '', Number(flag('uses') ?? 1), Number(flag('days') ?? 14)));
        console.log(code);
      });
    case 'set-password':
      return withDb(async (db) => {
        const u = await userByMail(db, need('email'));
        const hash = await hashPassword(await askPassword([u.email]));
        await db.tx(async (q) => {
          await q.run('update users set password_hash = $2 where id = $1', [u.id, hash]);
          await q.run('delete from sessions where user_id = $1', [u.id]);
          await audit(q, null, { permission: 'user.manage', action: 'account.password-set', objectType: 'account', objectId: u.id });
        });
        console.log('Passwort geändert, alle Sitzungen beendet.');
      });
    case 'reset-2fa':
      return withDb(async (db) => {
        const u = await userByMail(db, need('email'));
        await db.tx(async (q) => {
          await q.run(`update users set totp_enabled_at = null, totp_secret = null, recovery_hashes = '{}' where id = $1`, [u.id]);
          await q.run('delete from passkeys where user_id = $1', [u.id]);
          await q.run('delete from sessions where user_id = $1', [u.id]);
          await audit(q, null, { permission: 'user.manage', action: 'account.2fa-reset', objectType: 'account', objectId: u.id });
        });
        console.log('Zwei-Faktor-Anmeldung entfernt, alle Sitzungen beendet.');
      });
    case 'hold-waiting':
      return withDb(async (db) => console.log(`${await holdWaiting(db)} wartende Konten für die ältere Version gesperrt.`));
    case 'reapply-erasures':
      return withDb(async (db, cfg) => console.log(`${await reapplyErasures({ db, cfg, keys: new Keys(cfg.APP_SECRET) })} Löschung(en) erneut ausgeführt.`));
    default:
      console.log(HELP);
      if (command && command !== 'help') process.exitCode = 1;
  }
}

run().catch((e: Error) => stop(e.message));
