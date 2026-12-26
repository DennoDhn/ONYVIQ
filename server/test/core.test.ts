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
  it('wants to be told whether mail goes to real people', () => {
    const resend = { ...base, RESEND_API_KEY: 're_synthetic_key_0001', MAIL_FROM: 'a@example.org' };
    expect(() => loadConfig(resend)).toThrow('MAIL_MODE fehlt');
    expect(loadConfig({ ...resend, MAIL_MODE: 'live' }).MAIL_MODE).toBe('live');
    expect(() => loadConfig({ ...resend, MAIL_MODE: 'test' })).toThrow('MAIL_TEST_TO');
  });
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
  it('brings a database of version 0.7 with rooms, team and proposals to 0.8, and hides protected rooms from older code', async () => {
    const old = await createDatabase();
    await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app', upTo: '002_zzz' });
    const a = randomUUID();
    let before: unknown[] = [];
    await admin(async (c) => {
      await c.query(`insert into users (id, email, email_key, password_hash, adult_confirmed_at) values ($1, 'x@example.org', 'x@example.org', 'x', now())`, [a]);
      await c.query(`insert into profiles (user_id, nick, nick_key) values ($1, 'Bestand', 'bestand')`, [a]);
      await c.query(`insert into role_grants (user_id, role, scope_kind, scope_id) select $1, 'host', 'room', id from rooms where id <> 'global' limit 1`, [a]);
      await c.query(`insert into room_members (room_id, user_id) select id, $1 from rooms where id <> 'global'`, [a]);
      await c.query(`insert into room_proposals (user_id, name, description) values ($1, 'Alter Vorschlag', 'Aus der Zeit davor')`, [a]);
      before = (await c.query('select id, name, status, joined from rooms r join lateral (select count(*)::int as joined from room_members m where m.room_id = r.id) x on true order by id')).rows;
    }, old.ownerUrl);
    expect(await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' })).toEqual(['003_communities.sql', '004_platform.sql', '005_companion.sql', '006_launch.sql']);
    await admin(async (c) => {
      expect((await c.query('select id, name, status, joined from rooms r join lateral (select count(*)::int as joined from room_members m where m.room_id = r.id) x on true order by id')).rows).toEqual(before);
      // Nothing becomes stricter or looser by the update alone, and the protected area stays shut.
      expect((await c.query(`select count(*)::int as n from rooms where kind not in ('open', 'moderated') or area_id is not null`)).rows[0].n).toBe(0);
      expect((await c.query(`select status from areas`)).rows).toEqual([{ status: 'closed' }]);
      expect((await c.query(`select kind from room_proposals`)).rows).toEqual([{ kind: 'open' }]);
      await c.query(`update rooms set kind = 'protected' where id = (select id from rooms where id <> 'global' order by id limit 1)`);
      await c.query(`insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, 'trustreviewer', 'global', null)`, [a]);
    }, old.ownerUrl);
    await admin(async (c) => {
      const count = async () => (await c.query('select (select count(*)::int from rooms) as rooms, (select count(*)::int from role_grants) as grants')).rows[0];
      expect(await count()).toEqual({ rooms: before.length - 1, grants: 1 });
      await c.query('set onyviq.spaces = 1');
      expect(await count()).toEqual({ rooms: before.length, grants: 2 });
    }, old.appUrl);
    await old.drop();
  });
  it('brings version 0.8.3 to 0.9, keeps its data and hides new roles and notices from it after a rollback', async () => {
    const old = await createDatabase();
    await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app', upTo: '003_zzz' });
    const a = randomUUID();
    await admin(async (c) => {
      await c.query(`insert into users (id, email, email_key, password_hash, adult_confirmed_at) values ($1, 'x@example.org', 'x@example.org', 'x', now())`, [a]);
      await c.query(`insert into profiles (user_id, nick, nick_key, prefs) values ($1, 'Bestand', 'bestand', '{"theme":"saphir"}')`, [a]);
      await c.query(`insert into role_grants (user_id, role, scope_kind) values ($1, 'owner', 'global')`, [a]);
      await c.query(`insert into notices (user_id, kind) values ($1, 'security')`, [a]);
      await c.query(`insert into email_tokens (token_hash, user_id, purpose, expires_at) values ('\\x01', $1, 'reset', now() + interval '1 hour')`, [a]);
    }, old.ownerUrl);
    expect(await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' })).toEqual(['004_platform.sql', '005_companion.sql', '006_launch.sql']);
    await admin(async (c) => {
      expect((await c.query('select prefs from profiles')).rows).toEqual([{ prefs: { theme: 'saphir' } }]);
      expect((await c.query('select purpose from email_tokens')).rows).toEqual([{ purpose: 'reset' }]);
      expect((await c.query('select count(*)::int as n from mailboxes')).rows[0].n).toBe(9);
      await c.query(`insert into role_grants (user_id, role, scope_kind) values ($1, 'analyst', 'global')`, [a]);
      await c.query(`insert into notices (user_id, kind) values ($1, 'ticket')`, [a]);
    }, old.ownerUrl);
    await admin(async (c) => {
      const seen = async () => (await c.query('select (select count(*)::int from role_grants) as roles, (select count(*)::int from notices) as notices')).rows[0];
      expect(await seen()).toEqual({ roles: 1, notices: 1 });
      // What 0.8.3 writes and clears still works.
      await c.query(`insert into notices (user_id, kind) values ($1, 'mention')`, [a]);
      await c.query('set onyviq.spaces = 1');
      await c.query('set onyviq.platform = 1');
      expect(await seen()).toEqual({ roles: 2, notices: 3 });
    }, old.appUrl);
    await old.drop();
  });
  it('brings version 0.9.0 to 0.10, keeps titles, days and events, and hides what 0.9.0 does not know after a rollback', async () => {
    const old = await createDatabase();
    await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app', upTo: '004_zzz' });
    const a = randomUUID();
    await admin(async (c) => {
      await c.query(`insert into users (id, email, email_key, password_hash, adult_confirmed_at) values ($1, 'x@example.org', 'x@example.org', 'x', now())`, [a]);
      await c.query(`insert into profiles (user_id, nick, nick_key, titles, title) values ($1, 'Bestand', 'bestand', '{pioneer,veteran}', 'pioneer')`, [a]);
      await c.query(`insert into messages (channel_id, seq, rev, author_id, text, created_at) select 'global', g, g, $1, 'Hallo', now() - interval '1 day' * (g / 2) from generate_series(2, 9) g`, [a]);
      await c.query(`insert into community_events (title, description, room_id, host_id, starts_at, ends_at, status, created_by) values ('Alt', '', 'global', $1, now() + interval '1 day', now() + interval '26 hours', 'approved', $1)`, [a]);
      await c.query(`insert into cases (category, reporter_id, subject_id) values ('spam', $1, $1)`, [a]).catch(() => {});
    }, old.ownerUrl);
    expect(await migrate(old.ownerUrl, MIGRATIONS, { appRole: 'onyviq_test_app' })).toEqual(['005_companion.sql', '006_launch.sql']);
    await admin(async (c) => {
      expect((await c.query('select look, level, quiet, titles from profiles')).rows).toEqual([{ look: { title: 'pioneer' }, level: 1, quiet: null, titles: ['pioneer', 'veteran'] }]);
      expect((await c.query('select award_id from user_awards order by 1')).rows.map((r) => r.award_id)).toEqual(['pioneer', 'veteran']);
      expect((await c.query('select days from user_progress')).rows).toEqual([{ days: 4 }]);
      expect((await c.query('select audience, room_id from community_events')).rows).toEqual([{ audience: 'room', room_id: 'global' }]);
      await c.query(`insert into community_events (title, description, audience, place, starts_at, ends_at, status) values ('Neu', '', 'community', 'Kiel', now() + interval '1 day', now() + interval '26 hours', 'approved')`);
      await c.query(`insert into notices (user_id, kind) values ($1, 'traffic'), ($1, 'news')`, [a]);
    }, old.ownerUrl);
    await admin(async (c) => {
      // The way 0.9.0 speaks to the database.
      await c.query('set onyviq.spaces = 1');
      await c.query('set onyviq.platform = 1');
      const seen = async () => (await c.query('select (select count(*)::int from community_events) as events, (select count(*)::int from notices) as notices')).rows[0];
      expect(await seen()).toEqual({ events: 1, notices: 1 });
      await c.query(`insert into community_events (title, description, room_id, host_id, starts_at, ends_at, status, created_by) values ('Aus 0.9', '', 'global', $1, now() + interval '1 day', now() + interval '26 hours', 'approved', $1)`, [a]);
      await c.query('set onyviq.companion = 1');
      expect(await seen()).toEqual({ events: 3, notices: 2 });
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
