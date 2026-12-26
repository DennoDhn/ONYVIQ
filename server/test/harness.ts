import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { WebSocket } from 'ws';
import type { Role } from '../../src/domain/types';
import { buildApp, type App } from '../src/app';
import { loadConfig, type Config } from '../src/config';
import { createInvite } from '../src/council';
import type { Transport } from '../src/mail';
import { migrate } from '../src/migrate';

export const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://onyviq_test:test@127.0.0.1:5432/postgres';
export const MIGRATIONS = join(import.meta.dirname, '../migrations');
const APP_ROLE = 'onyviq_test_app';
export const PASSWORD = 'kupfer-regen-tasse';

export async function admin<T>(fn: (c: pg.Client) => Promise<T>, url = ADMIN_URL): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export function urlFor(db: string, role?: string) {
  const u = new URL(ADMIN_URL);
  u.pathname = `/${db}`;
  if (role) [u.username, u.password] = [role, 'app'];
  return u.toString();
}

export async function createDatabase() {
  const name = `onyviq_t_${randomBytes(5).toString('hex')}`;
  await admin(async (c) => {
    await c.query('select pg_advisory_lock(1)');
    await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${APP_ROLE}') then create role ${APP_ROLE} login password 'app'; end if; end $$`);
    await c.query(`create database ${name}`);
  });
  return { name, ownerUrl: urlFor(name), appUrl: urlFor(name, APP_ROLE), drop: () => admin((c) => c.query(`drop database if exists ${name} with (force)`)) };
}

const quiet = { info: () => {}, warn: () => {}, error: (o: object) => console.error('SERVER', JSON.stringify(o)) };

export async function setup(env: Record<string, string> = {}, opts: { push?: Parameters<typeof buildApp>[1] extends infer O ? (O extends { push?: infer P } ? P : never) : never } = {}) {
  const db = await createDatabase();
  await migrate(db.ownerUrl, MIGRATIONS, { appRole: APP_ROLE });
  const mails: { to: string; subject: string; text: string; html: string; kind: string; headers?: Record<string, string> }[] = [];
  const fake: Transport = { name: 'smtp', deliver: async (m) => void mails.push({ to: m.to, subject: m.subject, text: m.text, html: m.html, kind: m.kind, headers: m.headers }) };
  // With a key of Resend the real transport talks to the stand-in at RESEND_API_URL.
  const transport = env.RESEND_API_KEY ? undefined : env.SMTP_URL !== undefined ? fake : null;
  const make = (port = 0): Config => loadConfig({ APP_ENV: 'test', APP_ORIGIN: 'http://localhost', DATABASE_URL: db.appUrl, APP_SECRET: 'x'.repeat(48), PORT: String(port), MEDIA_DIR: mkdtempSync(join(tmpdir(), 'onyviq-media-')), ERASURE_LOG: join(mkdtempSync(join(tmpdir(), 'onyviq-erase-')), 'log'), EXPORT_DIR: mkdtempSync(join(tmpdir(), 'onyviq-export-')), MAIL_FROM: 'ONYVIQ <noreply@onyviq.test>', ...env });
  let cfg = make();
  const boot = async (port = 0) => {
    const app = await buildApp(cfg, { log: quiet, transport, push: opts.push });
    await app.server.listen({ host: '127.0.0.1', port });
    return app;
  };
  let app = await boot();
  const t = {
    db,
    mails,
    get app(): App {
      return app;
    },
    get cfg() {
      return cfg;
    },
    get port() {
      return (app.server.server.address() as { port: number }).port;
    },
    /** Same database, same port, new process state. */
    async restart(patch: Record<string, string> = {}) {
      const port = t.port;
      await app.close();
      cfg = { ...cfg, ...patch } as Config;
      app = await boot(port);
    },
    sql: <R extends Record<string, unknown> = Record<string, any>>(text: string, params: unknown[] = []) => admin(async (c) => (await c.query(text, params)).rows as R[], db.ownerUrl), // eslint-disable-line @typescript-eslint/no-explicit-any
    get ctx() {
      return app.ctx;
    },
    invite: (uses = 100) => app.ctx.db.tx((q) => createInvite(q, null, 'test', uses, 14)),
    client: () => new Client(t),
    /** A registered member with an account older than the newcomer limits. */
    async member(nick: string, o: { fresh?: boolean } = {}) {
      const c = new Client(t);
      await c.register(nick);
      if (!o.fresh) await t.sql(`update users set created_at = now() - interval '3 days' where id = $1`, [c.id]);
      return c;
    },
    async team(nick: string, role: Role, room?: string) {
      const c = await t.member(nick);
      await t.sql('update users set role_checked_at = now() where id = $1', [c.id]);
      await t.sql('insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, $2, $3, $4)', [c.id, role, room ? 'room' : 'global', room ?? null]);
      if (room) {
        await t.sql('update rooms set host_id = $2 where id = $1', [room, c.id]);
        await t.sql('insert into room_members values ($1, $2)', [room, c.id]);
      }
      await t.sql('update sessions set mfa = true where user_id = $1', [c.id]);
      app.ctx.people.invalidate(c.id);
      return c;
    },
    /** Role for a protected area, as the administration would assign it. */
    async areaTeam(nick: string, role: Role, area = 'safe-zone') {
      const c = await t.member(nick);
      await t.sql('update users set role_checked_at = now() where id = $1', [c.id]);
      await t.sql(`insert into role_grants (user_id, role, scope_kind, scope_id) values ($1, $2, 'area', $3)`, [c.id, role, area]);
      if (role !== 'trustreviewer') await t.sql(`insert into area_members (area_id, user_id, status, use_alias, confirmed_at) values ($1, $2, 'active', false, now())`, [area, c.id]);
      await t.sql('update sessions set mfa = true where user_id = $1', [c.id]);
      return c;
    },
    async stop() {
      await app.close();
      await db.drop();
    },
  };
  return t;
}
export type Harness = Awaited<ReturnType<typeof setup>>;

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Answer {
  status: number;
  body: any;
  headers: Headers;
}

/** An independent user session with its own cookie jar. */
export class Client {
  cookie = '';
  id = '';
  nick = '';
  /** Every client has its own address, as behind the real reverse proxy. */
  ip = `10.${randomBytes(3).join('.')}`;
  constructor(private t: { port: number; invite(uses?: number): Promise<{ code: string }> }) {}

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const raw = body instanceof Buffer;
    const init: RequestInit = {
      method,
      headers: { origin: 'http://localhost', 'x-forwarded-for': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : raw ? new Uint8Array(body) : JSON.stringify(body),
    };
    const url = `http://127.0.0.1:${this.t.port}${path.startsWith('/') ? path : `/api/${path}`}`;
    // A pooled connection from before a restart fails once, as in a browser.
    const res = await fetch(url, init).catch(() => fetch(url, init));
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!.endsWith('=') ? '' : set.split(';')[0]!;
    const text = await res.text();
    let parsed: any = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* binary */
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }
  /** The answer itself, for files. */
  raw = (p: string) => fetch(`http://127.0.0.1:${this.t.port}/api/${p}`, { headers: { cookie: this.cookie, 'x-forwarded-for': this.ip } });
  get = (p: string) => this.call('GET', p);
  post = (p: string, b: unknown = {}) => this.call('POST', p, b);
  put = (p: string, b: unknown = {}) => this.call('PUT', p, b);
  patch = (p: string, b: unknown = {}) => this.call('PATCH', p, b);
  del = (p: string, b?: unknown) => this.call('DELETE', p, b);

  static form(nick: string, invite: string | undefined, over: Record<string, unknown> = {}) {
    return { nick, birthDate: '1990-04-02', email: `${nick.toLowerCase()}@example.org`, password: PASSWORD, adultConfirmed: true, termsAccepted: true, invite, interests: ['talk'], ...over };
  }
  async register(nick: string, over: Record<string, unknown> = {}) {
    const a = await this.post('register', Client.form(nick, (await this.t.invite()).code, over));
    if (a.status !== 200) throw new Error(`register ${nick}: ${JSON.stringify(a.body)}`);
    this.nick = nick;
    this.id = (await this.get('bootstrap')).body.me.id;
    return this;
  }
  say(channelId: string, text: string, over: Record<string, unknown> = {}) {
    return this.post('messages', { channelId, clientId: randomUUID(), text, ...over });
  }

  async live(...subs: string[]) {
    const l = new Live(new WebSocket(`ws://127.0.0.1:${this.t.port}/api/live`, { headers: { origin: 'http://localhost', cookie: this.cookie } }));
    await l.wait((e) => e.t === 'ready');
    for (const c of subs) {
      l.send({ t: 'sub', c });
      await l.wait((e) => (e.t === 'subscribed' || e.t === 'refused') && e.c === c);
    }
    return l;
  }
}

export class Live {
  events: any[] = [];
  closed: number | null = null;
  private waiters: (() => void)[] = [];
  constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => {
      this.events.push(JSON.parse(String(d)));
      this.wake();
    });
    ws.on('close', (code) => {
      this.closed = code;
      this.wake();
    });
    ws.on('error', () => {});
  }
  private wake() {
    this.waiters.splice(0).forEach((w) => w());
  }
  send(o: unknown) {
    this.ws.send(JSON.stringify(o));
  }
  async until(ok: () => boolean, ms = 6000) {
    const end = Date.now() + ms;
    while (!ok()) {
      const left = end - Date.now();
      if (left <= 0) throw new Error(`timeout; events: ${JSON.stringify(this.events).slice(-600)}`);
      await new Promise<void>((r) => {
        const timer = setTimeout(r, left);
        this.waiters.push(() => (clearTimeout(timer), r()));
      });
    }
  }
  async wait(pred: (e: any) => boolean, ms = 6000): Promise<any> {
    await this.until(() => this.events.some(pred) || this.closed !== null, ms);
    const hit = this.events.find(pred);
    if (!hit) throw new Error(`closed ${this.closed}`);
    return hit;
  }
  waitText = (text: string) => this.wait((e) => e.t === 'msgs' && e.items.some((m: any) => m.text === text));
  messages = () => this.events.filter((e) => e.t === 'msgs').flatMap((e) => e.items);
  close = () => this.ws.close();
}

export async function befriend(a: Client, b: Client): Promise<string> {
  const r = await a.post('conversations', { peerId: b.id, note: 'Hallo!' });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  await b.post(`conversations/${r.body.id}/respond`, { accept: true });
  return r.body.id;
}
export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
