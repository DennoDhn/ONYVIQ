import { mailDomain } from './config';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { MailRefused, type Transport } from './mail';
import { render, type MailContent } from './mailTemplates';

/**
 * The way of every outgoing mail: written to the database together with the event that caused it,
 * handed over one after another, repeated after a fault, followed until it is delivered.
 *
 * No duplicates: one key per event here, and the same key at Resend for 24 hours. Repetition ends
 * before that. With SMTP a crash between hand-over and note could send a mail twice; Resend cannot.
 */

export type Stream = 'account' | 'desk' | 'newsletter';
export interface NewMail {
  /** One event, one key. */
  key: string;
  kind: string;
  to: string;
  userId?: string;
  stream?: Stream;
  /** Lower goes first. */
  priority?: number;
  /** Local part of the sender, e.g. `support`. Without it: MAIL_FROM. */
  from?: { box: string; name: string };
  replyTo?: string;
  headers?: Record<string, string>;
  /** Hours after which it is no longer worth sending. */
  hours?: number;
  newsletterId?: string;
  content: MailContent | { subject: string; text: string; html: string };
}

interface Payload {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

/** Waiting time before the next attempt. All together less than the 24 hours the key is remembered. */
const PAUSES_MIN = [1, 5, 15, 60, 180, 360, 600];

export const mailMac = (c: Pick<Ctx, 'keys'>, address: string) => c.keys.pseudonym('mail', address.trim().toLowerCase());
/** `a…@example.org`: enough for the team to recognise a delivery. */
export function mailHint(address: string): string {
  const [local = '', domain = ''] = address.trim().toLowerCase().split('@');
  return `${local.slice(0, 1)}…@${domain}`.slice(0, 80);
}
/** Addresses go into headers: one line, one @, nothing that could start another field. */
export const validAddress = (a: string) => a.length <= 254 && /^[^\s@<>",;:()[\]\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(a);
const oneLine = (s: string) => s.replace(/[\r\n\0]+/g, ' ').trim();

export class Outbox {
  private running: Promise<void> | null = null;
  private again = false;
  private pausedUntil = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Last problem with the provider itself, for the operation page. */
  problem: { text: string; at: number } | null = null;

  constructor(
    private c: () => Ctx,
    readonly transport: Transport | null,
  ) {}

  /** Mail can be sent at all. In test mode it goes to the test address only. */
  get enabled() {
    return !!this.transport;
  }
  get paused() {
    return this.pausedUntil > Date.now() ? this.pausedUntil : null;
  }

  /** Inside the transaction of the event. Call `kick` once that is stored. Returns the id, or nothing for a key that exists. */
  async add(q: Q, m: NewMail): Promise<string | undefined> {
    if (!this.enabled) return undefined;
    const c = this.c();
    if (!validAddress(m.to)) return undefined;
    const body = 'title' in m.content ? render(m.content, c.cfg.APP_ORIGIN) : m.content;
    const payload: Payload = {
      from: m.from ? `${oneLine(m.from.name).replace(/["<>,;:]/g, '')} <${m.from.box}@${mailDomain(c.cfg)}>` : c.cfg.MAIL_FROM,
      to: m.to,
      replyTo: m.replyTo,
      subject: oneLine(body.subject).slice(0, 300),
      text: body.text,
      html: body.html,
      headers: m.headers,
    };
    const r = await q.one(
      `insert into mail_outbox (idem_key, kind, stream, priority, user_id, payload, to_mac, to_hint, expires_at, newsletter_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(hours => $9), $10) on conflict (idem_key) do nothing returning id`,
      [m.key, m.kind, m.stream ?? 'account', m.priority ?? (m.stream === 'newsletter' ? 9 : m.stream === 'desk' ? 5 : 1), m.userId ?? null, c.keys.seal(JSON.stringify(payload)), mailMac(c, m.to), mailHint(m.to), m.hours ?? 48, m.newsletterId ?? null],
    );
    return r?.id as string | undefined;
  }

  /** Both in one step, for events without a transaction. A problem with mail never undoes the event itself. */
  async post(m: NewMail) {
    try {
      await this.add(this.c().db, m);
    } catch (e) {
      this.c().log.error({ err: (e as Error).message, kind: m.kind }, 'mail not queued');
    }
    await this.kick();
  }

  /** Works the queue until nothing is due. Only one runs at a time. In tests the caller waits for it. */
  kick(): Promise<void> {
    if (!this.transport || this.stopped) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.work()
      .catch((e: Error) => this.c().log.warn({ err: e.message }, 'mail queue interrupted'))
      .finally(() => {
        this.running = null;
        if (this.again) {
          this.again = false;
          void this.kick();
        }
      });
    return this.c().cfg.APP_ENV === 'test' ? this.running : Promise.resolve();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  /** How many may still go out today, and how many of them may be newsletters. */
  private async allowance(): Promise<{ all: number; newsletter: number }> {
    const limit = this.c().cfg.MAIL_DAILY_LIMIT;
    if (!limit) return { all: Infinity, newsletter: Infinity };
    const r = await this.c().db.one(`select count(*) as n, count(*) filter (where stream = 'newsletter') as news from mail_outbox where sent_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'`);
    return { all: limit - r!.n, newsletter: Math.min(limit - r!.n, Math.floor(limit * 0.6) - r!.news) };
  }

  private async work() {
    const { db, cfg, log } = this.c();
    if (this.paused) return this.later(this.pausedUntil - Date.now());
    await db.run(`update mail_outbox set status = 'failed', payload = null, error = 'Zu spät: Die Nachricht wäre nicht mehr nützlich gewesen.', updated_at = now() where status in ('queued', 'sending') and expires_at < now()`);
    while (!this.stopped) {
      const left = await this.allowance();
      if (left.all <= 0) {
        this.problem = { text: 'Tagesgrenze für E-Mails erreicht (MAIL_DAILY_LIMIT)', at: Date.now() };
        return this.pause(86_400_000 - (Date.now() % 86_400_000) + 1000);
      }
      // `sending` with a passed time: the process ended in the middle. The same key makes the repetition harmless.
      const m = await db.one(
        `update mail_outbox set status = 'sending', attempts = attempts + 1, next_at = now() + interval '5 minutes', updated_at = now()
          where id = (select id from mail_outbox where status in ('queued', 'sending') and next_at <= now() and ($1 or stream <> 'newsletter') order by priority, next_at limit 1 for update skip locked) returning *`,
        [left.newsletter > 0],
      );
      if (!m) return this.plan();
      if (await db.one('select 1 from mail_suppressions where mac = $1', [m.to_mac])) {
        await this.finish(m.id, 'suppressed', 'Diese Adresse nimmt keine E-Mails an.');
        continue;
      }
      const started = Date.now();
      try {
        const payload = JSON.parse(this.c().keys.open(m.payload)) as Payload;
        const test = cfg.MAIL_MODE === 'test';
        const id = await this.transport!.deliver({ ...payload, ...(test ? { to: cfg.MAIL_TEST_TO, subject: `[Test] ${payload.subject}` } : {}), key: `onyviq/${m.id}`, kind: m.kind });
        await db.run(`update mail_outbox set status = 'sent', provider_id = $2, payload = null, error = '', sent_at = now(), updated_at = now() where id = $1`, [m.id, id ?? null]);
        this.problem = null;
      } catch (e) {
        const r = e instanceof MailRefused ? e : new MailRefused((e as Error).message, 'later');
        log.warn({ kind: m.kind, err: r.message }, 'mail not accepted');
        if (r.how === 'mail') await this.finish(m.id, 'failed', r.message);
        else if (r.how === 'pause') {
          // Not the fault of this mail: it keeps its attempts.
          await db.run(`update mail_outbox set status = 'queued', attempts = attempts - 1, next_at = now(), error = $2, updated_at = now() where id = $1`, [m.id, r.message]);
          this.problem = { text: r.message, at: Date.now() };
          return this.pause(r.waitMs ?? 60_000);
        } else {
          const wait = PAUSES_MIN[m.attempts - 1];
          if (wait === undefined) await this.finish(m.id, 'failed', r.message);
          else await db.run(`update mail_outbox set status = 'queued', next_at = now() + make_interval(mins => $2), error = $3, updated_at = now() where id = $1`, [m.id, wait, r.message]);
          this.problem = { text: r.message, at: Date.now() };
        }
      }
      if (cfg.APP_ENV !== 'test') await new Promise((r) => setTimeout(r, Math.max(0, 1000 / cfg.MAIL_PER_SECOND - (Date.now() - started))));
    }
  }

  private finish(id: string, status: string, error: string) {
    return this.c().db.run('update mail_outbox set status = $2, payload = null, error = $3, updated_at = now() where id = $1', [id, status, error.slice(0, 300)]);
  }
  private pause(ms: number) {
    this.pausedUntil = Date.now() + ms;
    this.later(ms);
  }
  /** Sleeps exactly until the next mail is due. An empty queue costs nothing. */
  private async plan() {
    const r = await this.c().db.one(`select min(next_at) as at from mail_outbox where status in ('queued', 'sending') and stream <> 'newsletter'`);
    if (r?.at) this.later(Math.max(1000, r.at - Date.now()));
  }
  private later(ms: number) {
    clearTimeout(this.timer);
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.kick(), Math.min(ms, 3600_000));
    this.timer.unref();
  }
}

/** Numbers for the Council: last 30 days by day of sending and kind, and what is stuck. */
export async function mailFigures(c: Ctx) {
  const [byStatus, byKind, waiting, stopped] = await Promise.all([
    c.db.rows(`select status, count(*) as n from mail_outbox where created_at > now() - interval '30 days' group by status`),
    c.db.rows(`select kind, count(*) as n, count(*) filter (where status in ('bounced', 'complained', 'failed', 'suppressed')) as bad from mail_outbox where created_at > now() - interval '30 days' group by kind order by n desc limit 30`),
    c.db.one(`select count(*) as n, min(created_at) as oldest from mail_outbox where status in ('queued', 'sending')`),
    c.db.one('select count(*) as n from mail_suppressions'),
  ]);
  return {
    enabled: c.mail.enabled,
    mode: c.cfg.MAIL_MODE,
    provider: c.mail.transport?.name ?? null,
    receiving: !!(c.cfg.RESEND_API_KEY && c.cfg.RESEND_WEBHOOK_SECRET),
    paused: c.mail.paused,
    problem: c.mail.problem,
    limit: c.cfg.MAIL_DAILY_LIMIT,
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Record<string, number>,
    byKind: byKind.map((r) => ({ kind: r.kind as string, n: r.n as number, bad: r.bad as number })),
    waiting: waiting!.n as number,
    oldestWaiting: (waiting!.oldest ?? undefined) as number | undefined,
    suppressed: stopped!.n as number,
  };
}

/** Latest mails without content, for finding out what happened to one of them. */
export async function mailLog(c: Ctx, status: string | undefined) {
  return (await c.db.rows('select id, kind, stream, to_hint, status, attempts, error, created_at, sent_at, updated_at from mail_outbox where ($1::text is null or status = $1) order by created_at desc limit 100', [status ?? null])).map((r) => ({ id: r.id, kind: r.kind, stream: r.stream, to: r.to_hint, status: r.status, attempts: r.attempts, error: r.error, createdAt: r.created_at, sentAt: r.sent_at ?? undefined, updatedAt: r.updated_at }));
}
