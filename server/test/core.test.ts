import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { base32, hashPassword, Keys, matchTotp, totp, unbase32, verifyPassword } from '../src/crypto';
import { migrate } from '../src/migrate';
import { Buckets } from '../src/throttle';
import { assertEndpoint, inQuietHours } from '../src/push';
import { admin, createDatabase, MIGRATIONS } from './harness';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('configuration', () => {
  const base = { APP_ENV: 'alpha', APP_ORIGIN: 'https://chat.example.org', DATABASE_URL: 'postgres://x', APP_SECRET: 'x'.repeat(44) };
  it('accepts a closed alpha', () => expect(loadConfig(base).REGISTRATION).toBe('invite'));
  it.each([
    ['open registration in alpha', { REGISTRATION: 'open' }],
    ['open registration without release', { APP_ENV: 'production', REGISTRATION: 'open', IMPRINT_URL: 'x', PRIVACY_URL: 'x', TERMS_URL: 'x' }],
    ['private images without release', { FEATURE_PRIVATE_IMAGES: 'true', MEDIA_DIR: '/x' }],
    ['plain http', { APP_ORIGIN: 'http://chat.example.org' }],
    ['no second factor for the team', { REQUIRE_TEAM_MFA: 'false' }],
    ['production without legal pages', { APP_ENV: 'production' }],
    ['short secret', { APP_SECRET: 'short' }],
  ])('refuses %s', (_n, patch) => expect(() => loadConfig({ ...base, ...patch })).toThrow());
  it('never prints values', () => {
    try {
      loadConfig({ ...base, APP_SECRET: 'geheim-123' });
    } catch (e) {
      expect((e as Error).message).not.toContain('geheim-123');
    }
  });
});

describe('cryptography', () => {
  it('hashes passwords with Argon2id', async () => {
    const h = await hashPassword('kupfer-regen-tasse');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword('kupfer-regen-tasse', h)).toBe(true);
    expect(await verifyPassword('falsch', h)).toBe(false);
    expect(await hashPassword('kupfer-regen-tasse')).not.toBe(h);
  });
  it('matches the RFC 6238 test vectors', () => {
    const secret = base32(Buffer.from('12345678901234567890'));
    expect(unbase32(secret).toString()).toBe('12345678901234567890');
    expect(totp(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totp(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(matchTotp(secret, '287082', 0, 59_000)).toBe(1);
    expect(matchTotp(secret, '287082', 1, 59_000)).toBeNull();
  });
  it('seals secrets and detects tampering', () => {
    const k = new Keys('x'.repeat(44));
    const s = k.seal('ABC');
    expect(k.open(s)).toBe('ABC');
    expect(() => new Keys('y'.repeat(44)).open(s)).toThrow();
  });
});

it('limits bursts and refills', () => {
  const b = new Buckets(1, 2);
  expect([b.take('a', 0), b.take('a', 0), b.take('a', 0), b.take('b', 0), b.take('a', 1000)]).toEqual([true, true, false, true, true]);
});

it('only talks to known push services', () => {
  for (const ok of ['https://fcm.googleapis.com/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x']) expect(() => assertEndpoint(ok)).not.toThrow();
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'x']) expect(() => assertEndpoint(bad)).toThrow();
  expect(inQuietHours('Europe/Berlin', new Date('2026-12-01T21:30:00Z'))).toBe(true);
  expect(inQuietHours('Europe/Berlin', new Date('2026-12-01T11:00:00Z'))).toBe(false);
});

describe('migrations on PostgreSQL', () => {
  let db: Awaited<ReturnType<typeof createDatabase>>;
  beforeAll(async () => void (db = await createDatabase()));
  afterAll(() => db.drop());

  it('applies once, repeats without effect and keeps data', async () => {
    const first = await migrate(db.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' });
    expect(first.length).toBeGreaterThan(0);
    await admin((c) => c.query("update rooms set description = 'geändert' where id = 'global'"), db.ownerUrl);
    expect(await migrate(db.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' })).toEqual([]);
    expect((await admin((c) => c.query("select description from rooms where id = 'global'"), db.ownerUrl)).rows[0].description).toBe('geändert');
  });
  it('brings a database of version 0.6 with people and messages to the current state', async () => {
    const old = await createDatabase();
    await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app', upTo: '001_zzz' });
    const [a, b] = [randomUUID(), randomUUID()];
    await admin(async (c) => {
      for (const [id, nick] of [[a, 'Alt'], [b, 'Bestand']] as const) {
        await c.query(`insert into users (id, email, email_key, password_hash, adult_confirmed_at) values ($1, $2, $2, 'x', now())`, [id, `${nick}@example.org`]);
        await c.query('insert into profiles (user_id, nick, nick_key) values ($1, $2, lower($2))', [id, nick]);
      }
      await c.query(`insert into sessions (token_hash, user_id, expires_at) values ('\\x01', $1, now() + interval '1 day')`, [a]);
      await c.query(`insert into messages (channel_id, seq, rev, author_id, text) values ('global', 1, 1, $1, 'aus der alten Version')`, [a]);
      await c.query(`insert into signal_items (kind, title, body, author_id) values ('report', 'Entwurf', 'Text', $1)`, [a]);
    }, old.ownerUrl);
    expect((await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' })).length).toBeGreaterThan(0);
    // As the role of the application: new tables have to be reachable as well.
    await admin(async (c) => {
      expect((await c.query('select text, author_id from messages')).rows).toEqual([{ text: 'aus der alten Version', author_id: a }]);
      expect((await c.query('select count(*)::int as n from sessions where passkey_id is null')).rows[0].n).toBe(1);
      // Existing members are not greeted as if they were new.
      expect((await c.query('select count(*)::int as n from profiles where welcomed_at is null')).rows[0].n).toBe(0);
      await c.query(`insert into notices (user_id, kind) values ($1, 'mention')`, [b]);
      await c.query(`insert into passkeys (user_id, credential_id, public_key, algorithm, label) values ($1, decode(repeat('ab', 16), 'hex'), '\\x01', -7, 'Handy')`, [a]);
    }, old.appUrl);
    await old.drop();
  });
  it('runs in parallel without applying anything twice', async () => {
    const other = await createDatabase();
    const all = await Promise.all([1, 2, 3].map(() => migrate(other.ownerUrl, MIGRATIONS)));
    expect(all.flat().length).toBe(new Set(all.flat()).size);
    await other.drop();
  });
  it('rolls a broken migration back completely and refuses edited files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mig-'));
    const { readdirSync } = await import('node:fs');
    for (const f of readdirSync(MIGRATIONS)) copyFileSync(join(MIGRATIONS, f), join(dir, f));
    writeFileSync(join(dir, '999_broken.sql'), 'create table half_done (x int); select nothing_here();');
    await expect(migrate(db.ownerUrl, dir)).rejects.toThrow(/999_broken/);
    expect((await admin((c) => c.query("select to_regclass('half_done') as t"), db.ownerUrl)).rows[0].t).toBeNull();
    writeFileSync(join(dir, '001_core.sql'), '-- changed');
    await expect(migrate(db.ownerUrl, dir)).rejects.toThrow(/verändert/);
  });
  it('gives the application no way to change the audit log or the structure', async () => {
    const asApp = (sql: string) => admin((c) => c.query(sql), db.appUrl);
    await asApp(`insert into audit_events (permission, action, object_type, object_id, outcome) values ('x', 'x', 'x', '${randomUUID()}', 'success')`);
    await expect(asApp('delete from audit_events')).rejects.toThrow(/permission denied/);
    await expect(asApp("update audit_events set action = 'y'")).rejects.toThrow(/permission denied/);
    await expect(asApp('drop table messages')).rejects.toThrow(/must be owner/);
    await expect(admin((c) => c.query('delete from audit_events'), db.ownerUrl)).rejects.toThrow(/append-only/);
  });
});
