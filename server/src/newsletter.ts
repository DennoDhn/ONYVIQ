import { timingSafeEqual } from 'node:crypto';
import { CONSENT_VERSION, NEWSLETTER_TOPICS, type NewsletterTopic } from '../../src/domain/newsletter';
import type { Id } from '../../src/domain/types';
import { rolesOf } from '../../src/domain/permissions';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { newToken, sha256 } from './crypto';
import type { Q, Row } from './db';
import { AppError, conflict, invalid, notFound } from './errors';
import { newsletterConfirm, renderNewsletter, type NewsletterTemplate } from './mailTemplates';
import { clean, cleanLine } from './mailText';

import { mailMac } from './outbox';
import { may, type Me } from './session';
import { throttle } from './throttle';

/**
 * Newsletter: only for members who ordered it and confirmed the order from their own inbox.
 * Kept apart from account mails: own table, own sender, own share of the daily limit.
 */

const consent = (q: Q, mac: Buffer, event: string, topics: string[], source: string) => q.run('insert into newsletter_consents (mac, event, topics, wording, source) values ($1, $2, $3, $4, $5)', [mac, event, topics, CONSENT_VERSION, source]);
const names = (topics: string[]) => topics.map((t) => NEWSLETTER_TOPICS[t as NewsletterTopic].label).join(', ');

/* ------------------------------------------------------------- subscriber */

export async function mine(c: Ctx, me: Me) {
  const s = await c.db.one('select topics, status, email, requested_at, confirmed_at from newsletter_subscribers where user_id = $1', [me.id]);
  return { topics: (s?.topics ?? []) as NewsletterTopic[], status: (s?.status ?? 'none') as 'none' | 'pending' | 'active' | 'unsubscribed' | 'undeliverable', confirmedAt: (s?.confirmed_at ?? undefined) as number | undefined };
}

type Reader = { id: Id; row: Row };
export async function order(c: Ctx, me: Reader, topics: NewsletterTopic[], source = 'profile') {
  const mac = mailMac(c, me.row.email);
  const s = await c.db.one('select * from newsletter_subscribers where user_id = $1', [me.id]);
  if (!topics.length) return leave(c, me);
  // Already confirmed: another choice of topics is covered by the same consent and only recorded.
  if (s?.status === 'active' && mac.equals(s.mac)) {
    await c.db.tx(async (q) => {
      await q.run('update newsletter_subscribers set topics = $2 where id = $1', [s.id, topics]);
      await consent(q, mac, 'changed', topics, 'profile');
    });
    return;
  }
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  await throttle(c.db, `newsletter:${me.id}`, 3, 86_400, 'Heute können wir keine weitere Bestätigung schicken.');
  if (await c.db.one('select 1 from mail_suppressions where mac = $1', [mac])) throw conflict('Diese Adresse nimmt keine E-Mails von uns an.');
  const token = newToken();
  await c.db.tx(async (q) => {
    await q.run(
      `insert into newsletter_subscribers (user_id, email, mac, topics, status, token_hash) values ($1, $2, $3, $4, 'pending', $5)
       on conflict (user_id) do update set email = $2, mac = $3, topics = $4, status = 'pending', token_hash = $5, requested_at = now(), confirmed_at = null, ended_at = null`,
      [me.id, me.row.email, mac, topics, sha256(token)],
    );
    await consent(q, mac, 'requested', topics, source);
  });
  await c.mail.post({ key: `newsletter-order:${sha256(token).toString('base64url')}`, kind: 'newsletter-confirm', to: me.row.email, userId: me.id, hours: 72, content: newsletterConfirm(`${c.cfg.APP_ORIGIN}/#/newsletter/confirm/${token}`, names(topics)) });
}

export async function confirm(c: Ctx, token: string) {
  await c.db.tx(async (q) => {
    const s = await q.one(`update newsletter_subscribers set status = 'active', confirmed_at = now(), token_hash = null where token_hash = $1 and status = 'pending' and requested_at > now() - interval '72 hours' returning mac, topics`, [sha256(token)]);
    if (!s) throw invalid('Dieser Link ist abgelaufen oder wurde schon benutzt.');
    await consent(q, s.mac, 'confirmed', s.topics, 'mail-link');
  });
}

async function end(q: Q, where: string, value: unknown, source: string) {
  const s = await q.one(`update newsletter_subscribers set status = 'unsubscribed', ended_at = now(), token_hash = null where ${where} = $1 and status in ('active', 'pending') returning mac, topics`, [value]);
  if (s) await consent(q, s.mac, 'withdrawn', s.topics, source);
}
export const leave = (c: Ctx, me: { id: Id }) => c.db.tx((q) => end(q, 'user_id', me.id, 'profile'));

const signature = (c: Ctx, id: Id) => c.keys.pseudonym('newsletter-leave', id).subarray(0, 18).toString('base64url');
const leaveToken = (c: Ctx, id: Id) => `${id}.${signature(c, id)}`;
/** Works without signing in and as often as somebody tries. The link never runs out. */
export async function leaveByLink(c: Ctx, token: string) {
  const [id = '', sig = ''] = token.split('.');
  const want = Buffer.from(signature(c, id));
  const got = Buffer.from(sig);
  if (!/^[0-9a-f-]{36}$/.test(id) || got.length !== want.length || !timingSafeEqual(got, want)) throw invalid('Dieser Link ist ungültig.');
  await c.db.tx((q) => end(q, 'id', id, 'mail-link'));
}

/* ---------------------------------------------------------------- editors */

const toLetter = (r: Row) => ({
  id: r.id as Id,
  subject: r.subject as string,
  preheader: r.preheader as string,
  template: r.template as NewsletterTemplate,
  body: r.body as string,
  topics: r.topics as NewsletterTopic[],
  status: r.status as 'draft' | 'review' | 'scheduled' | 'sending' | 'sent' | 'cancelled',
  authorId: (r.author_id ?? undefined) as Id | undefined,
  releasedBy: (r.released_by ?? undefined) as Id | undefined,
  sendAt: (r.send_at ?? undefined) as number | undefined,
  sentAt: (r.sent_at ?? undefined) as number | undefined,
  updatedAt: r.updated_at as number,
});
const need = (c: Ctx, me: Me, permission: 'newsletter.draft' | 'newsletter.release', action: string, id = '*') => requirePermission(c.db, me, permission, { action, objectType: 'newsletter', objectId: id });

export async function list(c: Ctx, me: Me) {
  await need(c, me, 'newsletter.draft', 'newsletter.list');
  const [rows, numbers, readers, topics, problems] = await Promise.all([
    c.db.rows('select * from newsletters order by updated_at desc limit 60'),
    c.db.rows(`select newsletter_id, count(*) as n, count(*) filter (where status in ('sent', 'delayed')) as sent, count(*) filter (where status = 'delivered') as delivered, count(*) filter (where status in ('bounced', 'failed', 'suppressed')) as undeliverable, count(*) filter (where status = 'complained') as complained, count(*) filter (where status in ('queued', 'sending')) as waiting from mail_outbox where newsletter_id is not null group by newsletter_id`),
    c.db.one(`select count(*) filter (where status = 'active') as active, count(*) filter (where status = 'pending') as pending, count(*) filter (where status = 'unsubscribed' and ended_at > now() - interval '30 days') as "left", count(*) filter (where status = 'undeliverable') as undeliverable from newsletter_subscribers`),
    c.db.rows(`select t as topic, count(*) as n from newsletter_subscribers, unnest(topics) t where status = 'active' group by t`),
    c.db.one(`select count(*) as n from mail_suppressions`),
  ]);
  const items = rows.map((r) => {
    const n = numbers.find((x) => x.newsletter_id === r.id);
    return { ...toLetter(r), figures: n && { total: n.n as number, waiting: n.waiting as number, sent: n.sent as number, delivered: n.delivered as number, undeliverable: n.undeliverable as number, complained: n.complained as number } };
  });
  return {
    items,
    canRelease: may(me, 'newsletter.release'),
    subscribers: { active: readers!.active as number, pending: readers!.pending as number, left: readers!.left as number, undeliverable: readers!.undeliverable as number, suppressed: problems!.n as number, topics: Object.fromEntries(topics.map((t) => [t.topic, t.n])) as Partial<Record<NewsletterTopic, number>> },
    people: await c.people.views([...new Set(rows.flatMap((r) => [r.author_id, r.released_by]).filter((x): x is Id => !!x))]),
  };
}

export interface Letter {
  subject: string;
  preheader: string;
  template: NewsletterTemplate;
  body: string;
  topics: NewsletterTopic[];
}
export async function save(c: Ctx, me: Me, n: Letter, id?: Id): Promise<{ id: Id }> {
  await need(c, me, 'newsletter.draft', 'newsletter.save', id);
  const values = [cleanLine(n.subject, 120), cleanLine(n.preheader, 160), n.template, clean(n.body), n.topics];
  if (!id) return { id: (await c.db.one('insert into newsletters (subject, preheader, template, body, topics, author_id) values ($1, $2, $3, $4, $5, $6) returning id', [...values, me.id]))!.id };
  // Any change ends a pending release: what was approved must be what is sent.
  const r = await c.db.one(`update newsletters set subject = $1, preheader = $2, template = $3, body = $4, topics = $5, author_id = $7, status = 'draft', released_by = null, send_at = null, updated_at = now() where id = $6 and status in ('draft', 'review') returning id`, [...values, id, me.id]);
  if (!r) throw conflict('Diese Ausgabe kann nicht mehr geändert werden.');
  return { id: r.id };
}

async function letter(q: Q, id: Id, lock = false) {
  const n = await q.one(`select * from newsletters where id = $1${lock ? ' for update' : ''}`, [id]);
  if (!n) throw notFound('Diese Ausgabe gibt es nicht.');
  return n;
}
export async function preview(c: Ctx, me: Me, n: Letter) {
  await need(c, me, 'newsletter.draft', 'newsletter.preview');
  const readers = (await c.db.one(`select count(*) as n from newsletter_subscribers where status = 'active' and topics && $1`, [n.topics]))!.n as number;
  return { ...renderNewsletter(n, `${c.cfg.APP_ORIGIN}/#/newsletter`, c.cfg.APP_ORIGIN), readers };
}
/** To the own confirmed address only: the test cannot be used to write to somebody else. */
export async function test(c: Ctx, me: Me, id: Id) {
  await need(c, me, 'newsletter.draft', 'newsletter.test', id);
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if (!me.row.email_verified_at) throw conflict('Bestätige zuerst deine eigene E-Mail-Adresse.');
  await throttle(c.db, `newsletter-test:${me.id}`, 10, 3600);
  const n = (await letter(c.db, id)) as unknown as Letter;
  const body = renderNewsletter(n, `${c.cfg.APP_ORIGIN}/#/newsletter`, c.cfg.APP_ORIGIN);
  await c.mail.post({ key: `newsletter-test:${newToken()}`, kind: 'newsletter-test', to: me.row.email, userId: me.id, from: { box: 'newsletter', name: 'ONYVIQ Newsletter' }, content: { ...body, subject: `[Probe] ${body.subject}` } });
}

export async function submit(c: Ctx, me: Me, id: Id) {
  await need(c, me, 'newsletter.draft', 'newsletter.submit', id);
  const n = await letter(c.db, id);
  if ((n.body as string).trim().length < 20) throw invalid('Der Text ist noch zu kurz.', { fields: { body: 'Der Text ist noch zu kurz.' } });
  if (!(await c.db.run(`update newsletters set status = 'review', updated_at = now() where id = $1 and status = 'draft'`, [id]))) throw conflict('Diese Ausgabe ist kein Entwurf mehr.');
}

/** Two people: whoever wrote it does not release it. Only the owner may do both, and that is recorded. */
export async function release(c: Ctx, me: Me, id: Id, d: { approve: boolean; sendAt?: number }) {
  const entry = { action: d.approve ? 'newsletter.release' : 'newsletter.return', objectType: 'newsletter', objectId: id };
  await requirePermission(c.db, me, 'newsletter.release', entry);
  if (d.approve && !c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  await c.db.tx(async (q) => {
    const n = await letter(q, id, true);
    if (n.status !== 'review') throw conflict('Diese Ausgabe wartet nicht auf eine Freigabe.');
    const self = n.author_id === me.id;
    if (d.approve && self && !rolesOf(me.actor).includes('owner')) await refuse(c.db, me, { ...entry, permission: 'newsletter.release' }, 'Eigene Ausgaben gibt eine andere Person frei');
    await q.run(`update newsletters set status = $2, released_by = $3, send_at = $4, updated_at = now() where id = $1`, [id, d.approve ? 'scheduled' : 'draft', d.approve ? me.id : null, d.approve ? new Date(Math.max(Date.now(), d.sendAt ?? 0)) : null]);
    await audit(q, me, { ...entry, permission: 'newsletter.release', reason: self && d.approve ? 'Selbst verfasst und freigegeben (Owner)' : undefined });
  });
  await tick(c);
}

export async function cancel(c: Ctx, me: Me, id: Id) {
  const entry = { action: 'newsletter.cancel', objectType: 'newsletter', objectId: id };
  await requirePermission(c.db, me, 'newsletter.release', entry);
  await c.db.tx(async (q) => {
    if (!(await q.run(`update newsletters set status = 'cancelled', updated_at = now() where id = $1 and status in ('scheduled', 'sending')`, [id]))) throw conflict('Diese Ausgabe kann nicht mehr gestoppt werden.');
    await q.run(`update mail_outbox set status = 'cancelled', payload = null, updated_at = now() where newsletter_id = $1 and status = 'queued'`, [id]);
    await audit(q, me, { ...entry, permission: 'newsletter.release' });
  });
}
export async function remove(c: Ctx, me: Me, id: Id) {
  await need(c, me, 'newsletter.draft', 'newsletter.delete', id);
  if (!(await c.db.run(`delete from newsletters where id = $1 and status in ('draft', 'review', 'cancelled')`, [id]))) throw conflict('Verschickte Ausgaben bleiben erhalten.');
}

/** Once a minute: puts due issues into the queue, 200 readers at a time, and remembers how far it got. */
export async function tick(c: Ctx) {
  if (!c.modules.on('newsletter') || !c.mail.enabled) return;
  await c.db.run(`update newsletters set status = 'sending' where status = 'scheduled' and send_at <= now()`);
  for (const { id } of await c.db.rows(`select id from newsletters where status = 'sending' order by send_at`)) {
    for (let more = true; more; ) {
      more = await c.db.tx(async (q) => {
        const n = await q.one(`select * from newsletters where id = $1 and status = 'sending' for update`, [id]);
        if (!n) return false;
        const rows = await q.rows(`select id, email, user_id from newsletter_subscribers where status = 'active' and topics && $1 and ($2::uuid is null or id > $2) order by id limit 200`, [n.topics, n.cursor]);
        for (const s of rows) {
          const token = leaveToken(c, s.id);
          await c.mail.add(q, {
            key: `newsletter:${n.id}:${s.id}`,
            kind: 'newsletter',
            stream: 'newsletter',
            to: s.email,
            userId: s.user_id ?? undefined,
            newsletterId: n.id,
            hours: 24 * 14,
            from: { box: 'newsletter', name: 'ONYVIQ Newsletter' },
            headers: { 'List-Unsubscribe': `<${c.cfg.APP_ORIGIN}/api/newsletter/leave/${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
            content: renderNewsletter(n as unknown as Letter, `${c.cfg.APP_ORIGIN}/#/newsletter/leave/${token}`, c.cfg.APP_ORIGIN),
          });
        }
        if (rows.length) await q.run('update newsletters set cursor = $2 where id = $1', [id, rows.at(-1)!.id]);
        else await q.run(`update newsletters set status = 'sent', sent_at = now() where id = $1 and not exists (select 1 from mail_outbox where newsletter_id = $1 and status in ('queued', 'sending'))`, [id]);
        return rows.length > 0;
      });
    }
    await c.mail.kick();
    await c.db.run(`update newsletters set status = 'sent', sent_at = now() where id = $1 and status = 'sending' and not exists (select 1 from mail_outbox where newsletter_id = $1 and status in ('queued', 'sending'))`, [id]);
  }
  await c.db.run(`delete from newsletter_subscribers where (status = 'pending' and requested_at < now() - interval '7 days') or (status = 'unsubscribed' and ended_at < now() - interval '30 days')`);
}

/* ---------------------------------------------------------- announcements */

/** Appears in the app under notices. No mail, no push. */
export async function announce(c: Ctx, me: Me, a: { title: string; body: string; audience: 'all' | 'team' }) {
  const entry = { action: 'announcement.publish', objectType: 'announcement', objectId: a.audience };
  await requirePermission(c.db, me, 'announce.publish', entry);
  await throttle(c.db, 'announcements', 3, 86_400, 'Mehr als drei Ankündigungen am Tag wären zu viel.');
  const [title, body] = [cleanLine(a.title, 80), clean(a.body).trim()];
  await c.db.tx(async (q) => {
    await q.run('insert into announcements (title, body, audience, author_id) values ($1, $2, $3, $4)', [title, body, a.audience, me.id]);
    await q.run(`insert into notices (user_id, kind, text, url) select u.id, 'news', $1, '' from users u where u.status = 'active' and ($2 = 'all' or exists (select 1 from role_grants g where g.user_id = u.id and g.revoked_at is null))`, [`${title}: ${body}`, a.audience]);
    await audit(q, me, { ...entry, permission: 'announce.publish', reason: title });
  });
  // One signal for everybody who is there; each app then asks for its own notices.
  c.hub.toAll({ t: 'notice' });
}
export async function announcements(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'announce.publish', { action: 'announcement.list', objectType: 'announcement', objectId: '*' });
  return (await c.db.rows('select * from announcements order by created_at desc limit 30')).map((r) => ({ id: r.id as Id, title: r.title as string, body: r.body as string, audience: r.audience as string, at: r.created_at as number }));
}
