// Starts the real server with the live app on a real PostgreSQL.
//   node scripts/dev-live.mjs          development: keeps its database (onyviq_dev), http://localhost:3000
//   node scripts/dev-live.mjs --e2e    browser tests: new database every time, http://localhost:4180
//   node scripts/dev-live.mjs --launch the same with every release approved, http://localhost:4190
// Needs: npm run build:live && npm run build:server, and PG_ADMIN_URL (a role that may create databases).
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { SECRET, fakeResend } from './fake-resend.mjs';

// Tests of the way to the start (tests/launch): own server, because opening, closing and maintenance concern everybody on it.
const launch = process.argv.includes('--launch');
const e2e = launch || process.argv.includes('--e2e');
const admin = process.env.PG_ADMIN_URL ?? process.env.TEST_DATABASE_URL ?? 'postgres://onyviq_test:test@127.0.0.1:5432/postgres';
const name = launch ? 'onyviq_launch' : e2e ? 'onyviq_e2e' : 'onyviq_dev';
const role = 'onyviq_test_app';
const port = launch ? 4190 : e2e ? 4180 : 3000;
const tmp = new URL(launch ? '../node_modules/.tmp/launch/' : e2e ? '../node_modules/.tmp/e2e/' : '../node_modules/.tmp/dev/', import.meta.url).pathname;
for (const d of ['media', 'exports']) mkdirSync(`${tmp}${d}`, { recursive: true });

const url = (user, password) => {
  const u = new URL(admin);
  u.pathname = `/${name}`;
  if (user) [u.username, u.password] = [user, password];
  return u.toString();
};
const c = new pg.Client({ connectionString: admin });
await c.connect();
await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${role}') then create role ${role} login password 'app'; end if; end $$`);
if (e2e) await c.query(`drop database if exists ${name} with (force)`);
if (!(await c.query('select 1 from pg_database where datname = $1', [name])).rowCount) await c.query(`create database ${name}`);
await c.end();

const secretFile = `${tmp}secret`;
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('base64'), { mode: 0o600 });
const env = {
  ...process.env,
  APP_ENV: e2e ? 'test' : 'development',
  APP_ORIGIN: `http://localhost:${port}`,
  HOST: '127.0.0.1',
  PORT: String(port),
  DATABASE_URL: url(role, 'app'),
  APP_SECRET: readFileSync(secretFile, 'utf8'),
  REGISTRATION: 'invite',
  FEATURE_PRIVATE_IMAGES: 'true',
  FEATURE_SIGNAL: 'true',
  FEATURE_TRAFFIC: 'true',
  FEATURE_MARKET: 'true',
  FEATURE_ADS: 'true',
  FEATURE_GAMES: 'true',
  FEATURE_TRUST: 'true',
  PROOF_PROVIDER: 'test',
  FEATURE_SAFE_ZONE: 'true',
  MEDIA_DIR: `${tmp}media`,
  ERASURE_LOG: `${tmp}erasures.log`,
  WEB_ROOT: new URL('../dist-live', import.meta.url).pathname,
  LOG_LEVEL: 'warn',
  EXPORT_DIR: `${tmp}exports`,
  FEATURE_NEWSLETTER: 'true',
  // Browser tests: mail goes to a stand-in on this machine, never to anybody.
  ...(e2e ? { MAIL_FROM: 'ONYVIQ <noreply@example.org>', MAIL_DOMAIN: 'onyviq.de', RESEND_API_KEY: 're_synthetic_key_0001', RESEND_API_URL: `http://127.0.0.1:${port + 1}`, RESEND_WEBHOOK_SECRET: SECRET, MAIL_DAILY_LIMIT: '0', MAIL_PER_SECOND: '10' } : {}),
  ...(launch ? { MAIL_MODE: 'live', IMPRINT_URL: 'https://example.org/impressum', PRIVACY_URL: 'https://example.org/datenschutz', TERMS_URL: 'https://example.org/bedingungen', PREREGISTRATION_APPROVED: 'true', PUBLIC_RELEASE_APPROVED: 'true' } : {}),
};
if (e2e) fakeResend(port + 1, `http://127.0.0.1:${port}`);
execFileSync(process.execPath, ['dist-server/cli.mjs', 'migrate'], { env: { ...env, MIGRATE_DATABASE_URL: url(), APP_DB_ROLE: role }, stdio: ['ignore', 'inherit', 'inherit'] });
// The browser tests use the command line tool with the same settings.
writeFileSync(`${tmp}env.json`, JSON.stringify({ env, ownerUrl: url(), pid: process.pid }), { mode: 0o600 });

let child;
const start = () => {
  child = spawn(process.execPath, ['dist-server/main.mjs'], { env, stdio: 'inherit' });
};
start();
// SIGUSR2: stop the server for a moment and start it again, as an update does.
process.on('SIGUSR2', () => {
  child.once('exit', () => setTimeout(start, 1500));
  child.kill('SIGTERM');
});
for (const s of ['SIGTERM', 'SIGINT'])
  process.on(s, () => {
    child.once('exit', () => process.exit(0));
    child.kill('SIGTERM');
  });
console.log(`ONYVIQ: http://localhost:${port}`);
if (!e2e) console.log('Einladung erzeugen: siehe docs/DEPLOYMENT.md, Abschnitt „Lokal entwickeln“');
