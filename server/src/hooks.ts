import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Ctx } from './ctx';
import { AppError } from './errors';
import { receiveMail } from './mailroom';
import { count } from './stats';

/**
 * Messages from Resend: delivery reports and received mail. Accepted only with a valid signature
 * (Svix scheme) over the exact bytes, stored first and worked on afterwards, so nothing is lost when
 * the server restarts in between and a repeated delivery changes nothing.
 */

const TOLERANCE_MS = 5 * 60_000;

export function verifySignature(secret: string, headers: Record<string, string | string[] | undefined>, raw: Buffer, now = Date.now()): string | null {
  const get = (n: string) => [headers[`svix-${n}`], headers[`webhook-${n}`]].find((v) => typeof v === 'string') as string | undefined;
  const [id, timestamp, signatures] = [get('id'), get('timestamp'), get('signature')];
  if (!secret || !id || !timestamp || !signatures || id.length > 100 || !/^\d{1,12}$/.test(timestamp)) return null;
  // Old messages could be recorded ones that somebody sends again.
  if (Math.abs(now - Number(timestamp) * 1000) > TOLERANCE_MS) return null;
  const want = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.`).update(raw).digest();
  for (const s of signatures.split(' ').slice(0, 10)) {
    const [v, value] = s.split(',');
    const got = Buffer.from(value ?? '', 'base64');
    if (v === 'v1' && got.length === want.length && timingSafeEqual(got, want)) return id;
  }
  return null;
}

/** Only these are of interest. Opens and clicks are never recorded. */
const WANTED = new Set(['email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained', 'email.failed', 'email.suppressed', 'email.received']);

export async function acceptHook(c: Ctx, headers: Record<string, string | string[] | undefined>, raw: Buffer) {
  if (!c.cfg.RESEND_WEBHOOK_SECRET) throw new AppError(404, 'not_found', 'Nicht gefunden.');
  const id = verifySignature(c.cfg.RESEND_WEBHOOK_SECRET, headers, raw);
  if (!id) throw new AppError(401, 'signature', 'Die Signatur stimmt nicht.');
  let e: { type?: unknown; data?: unknown };
  try {
    e = JSON.parse(raw.toString('utf8')) as typeof e;
  } catch {
    throw new AppError(400, 'invalid', 'Nicht lesbar.');
  }
  if (typeof e.type !== 'string' || !WANTED.has(e.type) || !e.data || typeof e.data !== 'object') return { ok: true };
  await c.db.run('insert into mail_events (id, type, data) values ($1, $2, $3) on conflict (id) do nothing', [id, e.type, JSON.stringify(e.data).replace(/\\u0000/g, '')]);
  if (c.cfg.APP_ENV === 'test') await work(c);
  else void work(c);
  return { ok: true };
}

let running: Promise<void> | null = null;
/** Called after each message and once a minute. */
export function work(c: Ctx): Promise<void> {
  running ??= run(c)
    .catch((e: Error) => c.log.warn({ err: e.message }, 'mail events interrupted'))
    .finally(() => (running = null));
  return running;
}

async function run(c: Ctx) {
  for (;;) {
    const e = await c.db.one(
      `update mail_events set attempts = attempts + 1, next_at = now() + make_interval(mins => least(360, 2 * (attempts + 1) * (attempts + 1))) where id = (select id from mail_events where done_at is null and next_at <= now() order by next_at limit 1 for update skip locked) returning *`,
    );
    if (!e) return;
    try {
      const again = e.type === 'email.received' ? await receiveMail(c, e.data) : await delivery(c, e.type, e.data, e.attempts);
      // The report can arrive before the queue has noted the id of the mail.
      if (again === 'later') continue;
      await c.db.run('update mail_events set done_at = now(), data = null, error = $2 where id = $1', [e.id, '']);
    } catch (x) {
      const last = e.attempts >= 12;
      c.log.warn({ type: e.type, err: (x as Error).message, last }, 'mail event failed');
      await c.db.run('update mail_events set error = $2, done_at = case when $3 then now() end, data = case when $3 then null else data end where id = $1', [e.id, (x as Error).message.slice(0, 200), last]);
      if (last) count(c, 'mail.lost');
    }
  }
}

interface Report {
  email_id?: string;
  bounce?: { type?: string; subType?: string; message?: string };
  failed?: { reason?: string };
  suppressed?: { reason?: string };
}

async function delivery(c: Ctx, type: string, d: Report, attempts: number): Promise<'later' | void> {
  const m = d.email_id ? await c.db.one('select * from mail_outbox where provider_id = $1', [d.email_id]) : undefined;
  // Mails sent by hand from the dashboard of the provider are not ours.
  if (!m) return attempts < 3 ? 'later' : undefined;
  const set = (status: string, from: string[], error = '') => c.db.run('update mail_outbox set status = $2, error = $4, updated_at = now() where id = $1 and status = any($3)', [m.id, status, from, error.slice(0, 200)]);
  const stop = async (reason: 'bounce' | 'complaint') => {
    await c.db.run('insert into mail_suppressions (mac, hint, reason) values ($1, $2, $3) on conflict (mac) do update set reason = excluded.reason', [m.to_mac, m.to_hint, reason]);
    // Nobody gets a newsletter after a complaint or at an address that does not exist.
    const ended = await c.db.one(`update newsletter_subscribers set status = $2, ended_at = now() where mac = $1 and status in ('active', 'pending') returning topics`, [m.to_mac, reason === 'complaint' ? 'unsubscribed' : 'undeliverable']);
    if (ended) await c.db.run(`insert into newsletter_consents (mac, event, topics, wording, source) values ($1, $2, $3, '', $4)`, [m.to_mac, reason === 'complaint' ? 'withdrawn' : 'undeliverable', ended.topics, type]);
  };
  const early = ['sending', 'sent', 'delayed'];
  switch (type) {
    case 'email.delivered':
      return void (await set('delivered', early));
    case 'email.delivery_delayed':
      return void (await set('delayed', ['sending', 'sent']));
    case 'email.complained':
      await set('complained', [...early, 'delivered'], 'Als Spam gemeldet');
      count(c, 'mail.complained');
      return stop('complaint');
    case 'email.bounced': {
      const permanent = d.bounce?.type === 'Permanent';
      await set('bounced', [...early, 'delivered'], permanent ? 'Die Adresse gibt es nicht oder sie nimmt nichts an.' : `Vorläufig abgewiesen (${(d.bounce?.subType ?? 'unbekannt').replace(/[^\w]/g, '')})`);
      count(c, 'mail.bounced');
      if (permanent) await stop('bounce');
      return;
    }
    case 'email.suppressed':
      await set('suppressed', early, 'Beim Anbieter gesperrt');
      return stop(d.suppressed?.reason === 'previous_complaint' ? 'complaint' : 'bounce');
    case 'email.failed':
      return void (await set('failed', early, `Anbieter: ${(d.failed?.reason ?? 'unbekannt').replace(/[^\w ]/g, '').slice(0, 100)}`));
  }
}
