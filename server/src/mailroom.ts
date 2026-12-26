import { randomBytes } from 'node:crypto';
import type { Id } from '../../src/domain/types';
import { ROLE_PERMISSIONS, type Permission } from '../../src/domain/permissions';
import { audit, refuse, requirePermission } from './audit';
import { mailDomain } from './config';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { AppError, conflict, forbidden, invalid, notFound } from './errors';
import { MailRefused, resendApi } from './mail';
import { clean, cleanLine, htmlToText, parseAddress } from './mailText';
import { mailHint, mailMac, validAddress } from './outbox';
import { may, type Me } from './session';
import { count } from './stats';
import { openFromMail, replyFromMail } from './support';
import { throttle } from './throttle';

/**
 * Mailboxes of the team. Mail arrives at Resend and is fetched from there; no mail server runs here.
 * Each mailbox has its own permission. Opening a confidential conversation is recorded.
 */

const MAX_BODY = 100_000;
const SAFE_FILES: Record<string, RegExp> = {
  image: /^image\/(png|jpeg|gif|webp)$/,
  document: /^(application\/pdf|text\/plain|text\/csv|application\/vnd\.(openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|oasis\.opendocument\.(text|spreadsheet)))$/,
};
const SAFE_NAME = /\.(png|jpe?g|gif|webp|pdf|txt|log|csv|docx|xlsx|odt|ods)$/i;
export const MAX_ATTACHMENT = 10 * 1024 * 1024;
export const attachmentAllowed = (type: string, name: string, size: number | null) => (SAFE_FILES.image!.test(type) || SAFE_FILES.document!.test(type)) && SAFE_NAME.test(name) && (size ?? 0) <= MAX_ATTACHMENT;

/* --------------------------------------------------------------- receiving */

interface Received {
  from: string;
  to: string[];
  cc: string[] | null;
  subject: string | null;
  message_id: string | null;
  html: string | null;
  text: string | null;
  headers: Record<string, string> | null;
  authentication?: { spf?: string; dkim?: string; dmarc?: string } | null;
  attachments?: { id: string; filename?: string | null; content_type?: string | null; size?: number | null }[];
}

async function fetchMail(c: Ctx, id: string): Promise<Received> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('unerwartete Kennung');
  const res = await resendApi(c.cfg, 'GET', `/emails/receiving/${id}?html_format=cid`);
  if (!res.ok) throw new Error(`Resend ${res.status} beim Abholen`);
  return (await res.json()) as Received;
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 60) : []);

/** Which of our mailboxes is meant, and the key of a conversation in `support+key@…`. The most confidential one wins. */
async function addressed(c: Ctx, recipients: string[]): Promise<{ box: Row; key?: string } | undefined> {
  const domain = mailDomain(c.cfg);
  const boxes = await c.db.rows('select * from mailboxes where receives order by confidential desc, position');
  const ours = recipients.map(parseAddress).filter((r) => r.address.endsWith(`@${domain}`)).map((r) => r.address.split('@')[0]!.split('+'));
  for (const box of boxes) {
    const hit = ours.find(([local]) => local === box.id);
    if (hit) return { box, key: hit[1] && /^[a-z0-9]{16}$/.test(hit[1]) ? hit[1] : undefined };
  }
  return undefined;
}

/** One received mail: conversation, ticket, receipt. `meta` is what the webhook said, the content is fetched. */
export async function receiveMail(c: Ctx, meta: { email_id?: string; to?: unknown; cc?: unknown; received_for?: unknown }): Promise<void> {
  const id = String(meta.email_id ?? '');
  if (await c.db.one('select 1 from mail_messages where provider_id = $1', [id])) return;
  // Before anything is fetched: mail to unknown names on the domain is dropped.
  const target = await addressed(c, [...list(meta.to), ...list(meta.cc), ...list(meta.received_for)]);
  if (!target) return count(c, 'mail.unknown');
  const m = await fetchMail(c, id);
  const head = Object.fromEntries(Object.entries(m.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const from = parseAddress(head.from ?? m.from);
  const contact = validAddress(from.address) ? from.address : 'unbekannt@invalid';
  const { box } = target;
  try {
    await throttle(c.db, `mail-from:${mailMac(c, contact).toString('base64url')}`, 40, 86_400);
    await throttle(c.db, 'mail-in', 3000, 86_400);
  } catch {
    return count(c, 'mail.flood');
  }
  const auth = { spf: String(m.authentication?.spf ?? 'unknown'), dkim: String(m.authentication?.dkim ?? 'unknown'), dmarc: String(m.authentication?.dmarc ?? 'unknown') };
  const own = contact.endsWith(`@${mailDomain(c.cfg)}`);
  const automatic = !/^(no)?$/i.test(head['auto-submitted'] ?? '') || /^(bulk|list|junk|auto_reply)$/i.test(head.precedence ?? '') || !!head['list-id'] || /^(mailer-daemon|postmaster|no-?reply|donotreply)@/.test(contact);
  const forged = auth.dmarc === 'fail' || (auth.spf === 'fail' && auth.dkim !== 'pass') || own;
  const plain = clean(m.text ?? '').trim();
  const body = (plain || (m.html ? clean(htmlToText(m.html.slice(0, 2_000_000))) : '')).slice(0, MAX_BODY);
  const subject = cleanLine(m.subject ?? '', 300) || 'Ohne Betreff';
  const messageId = cleanLine(m.message_id ?? '', 400) || null;
  const refs = `${head['in-reply-to'] ?? ''} ${head.references ?? ''}`.slice(0, 8000).match(/<[^<>\s]{3,300}>/g)?.slice(-20) ?? [];

  const done = await c.db.tx(async (q) => {
    let t =
      (target.key && (await q.one('select * from mail_threads where reply_key = $1 and mailbox = $2 for update', [target.key, box.id]))) ||
      (refs.length ? await q.one('select t.* from mail_threads t where t.mailbox = $1 and lower(t.contact) = $2 and exists (select 1 from mail_messages m where m.thread_id = t.id and m.message_id = any($3)) limit 1 for update', [box.id, contact, refs]) : undefined);
    const isNew = !t;
    if (!t) {
      const known = await q.one(`select 1 from mail_threads where lower(contact) = $1 and folder = 'spam' limit 1`, [contact]);
      t = (await q.one('insert into mail_threads (mailbox, subject, contact, contact_name, folder, reply_key) values ($1, $2, $3, $4, $5, $6) returning *', [box.id, subject, contact, from.name, forged || known ? 'spam' : 'inbox', newKey()]))!;
    } else await q.run(`update mail_threads set folder = case when folder = 'archive' then 'inbox' else folder end, status = 'open', unread = true, last_at = now() where id = $1`, [t.id]);
    const msg = await q.one(
      `insert into mail_messages (thread_id, direction, sender, recipients, subject, body, from_html, message_id, provider_id, checks, automatic)
       values ($1, 'in', $2, $3, $4, $5, $6, $7, $8, $9, $10) on conflict (provider_id) do nothing returning id`,
      [t.id, contact, [...list(m.to), ...list(m.cc)].map((x) => cleanLine(x, 254)).slice(0, 20), subject, body, !plain && !!m.html, messageId, id, JSON.stringify(auth), automatic],
    );
    if (!msg) return null;
    for (const a of (m.attachments ?? []).slice(0, 20)) await q.run('insert into mail_attachments (message_id, provider_id, name, type, size) values ($1, $2, $3, $4, $5)', [msg.id, String(a.id).slice(0, 100), cleanLine((a.filename ?? '').replace(/[\\/:*?"<>|]/g, '_'), 200) || 'Anhang', cleanLine(a.content_type ?? 'application/octet-stream', 100).toLowerCase(), Number.isSafeInteger(a.size) ? a.size : null]);
    let number: number | undefined;
    if (box.permission === 'support.handle' && t.folder !== 'spam' && !automatic && c.modules.on('support')) number = isNew ? await openFromMail(q, t.id, subject, body) : await replyFromMail(q, t.id, body);
    return { thread: t, isNew, number };
  });
  if (!done) return;
  count(c, 'mail.in', box.id);
  c.hub.toAll({ t: 'desk' }, (x) => x.team);
  // A receipt goes only to a sender whose domain vouches for the mail: never to a forged address.
  if (done.isNew && box.auto_reply && box.auto_text && !automatic && done.thread.folder === 'inbox' && [auth.dmarc, auth.dkim, auth.spf].includes('pass')) {
    try {
      await throttle(c.db, `receipt:${box.id}:${mailMac(c, contact).toString('base64url')}`, 1, 86_400);
      await throttle(c.db, 'receipts', 100, 86_400);
    } catch {
      return;
    }
    // The subject of the other side is not repeated: nobody can use the receipt to spread a text.
    const name = done.number ? ` (ONY-${done.number})` : '';
    await c.mail.post({
      key: `receipt:${id}`,
      kind: 'receipt',
      stream: 'desk',
      to: contact,
      from: sender(box),
      replyTo: replyAddress(c, box.id, done.thread.reply_key),
      headers: { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All', ...(messageId ? { 'In-Reply-To': messageId, References: messageId } : {}) },
      content: { subject: `Deine Nachricht an ONYVIQ ist angekommen${name}`, title: 'Deine Nachricht ist angekommen', text: [box.auto_text], footer: `${box.name} · ${box.id}@${mailDomain(c.cfg)}. Diese Bestätigung wurde automatisch verschickt.` },
    });
  }
}

const newKey = () => {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(randomBytes(16), (b) => abc[b % 32]).join('');
};
const sender = (box: Row) => ({ box: box.id as string, name: box.id === 'info' || box.id === 'kontakt' ? 'ONYVIQ' : `ONYVIQ ${box.name}` });
const replyAddress = (c: Ctx, box: string, key: string) => `${box}+${key}@${mailDomain(c.cfg)}`;

/* ----------------------------------------------------------------- access */

const allowed = async (c: Ctx, me: Me) => (await c.db.rows('select * from mailboxes order by position')).filter((b) => may(me, b.permission as Permission));

async function openBox(c: Ctx, me: Me, id: string): Promise<Row> {
  const b = await c.db.one('select * from mailboxes where id = $1', [id]);
  if (!b) throw notFound('Dieses Postfach gibt es nicht.');
  await requirePermission(c.db, me, b.permission as Permission, { action: 'mail.open', objectType: 'mailbox', objectId: b.id });
  return b;
}
async function openThread(q: Q, me: Me, id: Id): Promise<Row> {
  const t = await q.one('select t.*, b.permission, b.confidential, b.name as box_name, b.sends, b.signature from mail_threads t join mailboxes b on b.id = t.mailbox where t.id = $1', [id]);
  // Not „forbidden“: whether there is such a conversation is confidential as well.
  if (!t || !may(me, t.permission as Permission)) throw notFound('Dieses Gespräch gibt es nicht.');
  return t;
}

/* ------------------------------------------------------------------- desk */

export async function overview(c: Ctx, me: Me) {
  const boxes = await allowed(c, me);
  if (!boxes.length) throw forbidden();
  const counts = await c.db.rows(`select mailbox, count(*) filter (where unread and folder = 'inbox') as unread, count(*) filter (where status <> 'done' and folder = 'inbox') as open from mail_threads where mailbox = any($1) group by mailbox`, [boxes.map((b) => b.id)]);
  const drafts = await c.db.rows('select d.id, d.mailbox, d.thread_id, d.recipient, d.subject, d.body, d.updated_at from mail_drafts d where d.author_id = $1 and d.mailbox = any($2) order by d.updated_at desc limit 50', [me.id, boxes.map((b) => b.id)]);
  return {
    domain: mailDomain(c.cfg),
    receiving: !!(c.cfg.RESEND_API_KEY && c.cfg.RESEND_WEBHOOK_SECRET),
    sending: c.mail.enabled,
    test: c.cfg.MAIL_MODE === 'test',
    manage: may(me, 'mail.manage'),
    boxes: boxes.map((b) => {
      const n = counts.find((x) => x.mailbox === b.id);
      return { id: b.id, name: b.name, purpose: b.purpose, receives: b.receives, sends: b.sends, confidential: b.confidential, autoReply: b.auto_reply, autoText: b.auto_text, signature: b.signature, unread: n?.unread ?? 0, open: n?.open ?? 0 };
    }),
    drafts: drafts.map((d) => ({ id: d.id, box: d.mailbox, threadId: d.thread_id ?? undefined, to: d.recipient, subject: d.subject, body: d.body, at: d.updated_at })),
  };
}

const toThread = (r: Row) => ({
  id: r.id as Id,
  box: r.mailbox as string,
  subject: r.subject as string,
  contact: r.contact as string,
  contactName: r.contact_name as string,
  folder: r.folder as string,
  status: r.status as string,
  assignedTo: (r.assigned_to ?? undefined) as Id | undefined,
  unread: r.unread as boolean,
  ticket: (r.ticket_number ?? undefined) as number | undefined,
  at: r.last_at as number,
});

export interface ThreadQuery {
  box?: string;
  folder: 'inbox' | 'archive' | 'spam' | 'sent';
  status?: 'open' | 'waiting' | 'done';
  assigned?: 'me' | 'nobody';
  q?: string;
  before?: number;
}
export async function threads(c: Ctx, me: Me, f: ThreadQuery) {
  const boxes = f.box ? [await openBox(c, me, f.box)] : await allowed(c, me);
  if (!boxes.length) throw forbidden();
  const rows = await c.db.rows(
    `select t.*, k.number as ticket_number from mail_threads t left join tickets k on k.thread_id = t.id
      where t.mailbox = any($1) and (case when $2 = 'sent' then exists (select 1 from mail_messages m where m.thread_id = t.id and m.direction = 'out' and not m.automatic) else t.folder = $2 end)
        and ($3::text is null or t.status = $3) and ($4::text is null or t.assigned_to is not distinct from (case when $4 = 'me' then $5::uuid end))
        and ($6::text is null or t.subject ilike $7 or t.contact ilike $7 or t.contact_name ilike $7 or exists (select 1 from mail_messages m where m.thread_id = t.id and to_tsvector('german', m.subject || ' ' || m.body) @@ websearch_to_tsquery('german', $6)))
        and ($8::float8 is null or t.last_at < to_timestamp($8 / 1000.0))
      order by t.last_at desc limit 41`,
    [boxes.map((b) => b.id), f.folder, f.status ?? null, f.assigned ?? null, me.id, f.q || null, `%${(f.q ?? '').replace(/[\\%_]/g, '\\$&')}%`, f.before ?? null],
  );
  const items = rows.slice(0, 40).map(toThread);
  return { items, more: rows.length > 40, people: await c.people.views(items.map((i) => i.assignedTo).filter((x): x is Id => !!x)) };
}

export async function thread(c: Ctx, me: Me, id: Id) {
  const t = await openThread(c.db, me, id);
  const [messages, files, notes, ticket, team, member] = await Promise.all([
    c.db.rows('select * from (select m.*, o.status as delivery, o.error as delivery_error from mail_messages m left join mail_outbox o on o.id = m.outbox_id where m.thread_id = $1 order by m.created_at desc limit 200) x order by created_at', [id]),
    c.db.rows('select a.* from mail_attachments a join mail_messages m on m.id = a.message_id where m.thread_id = $1', [id]),
    c.db.rows('select * from mail_notes where thread_id = $1 order by created_at', [id]),
    c.db.one('select id, number, status from tickets where thread_id = $1', [id]),
    colleagues(c, t.permission as Permission),
    // Who the sender is on ONYVIQ, only for those who manage accounts and only if the sender is genuine.
    may(me, 'user.manage') ? c.db.one(`select u.id from users u where u.email_key = $1 and u.email_verified_at is not null and exists (select 1 from mail_messages m where m.thread_id = $2 and m.direction = 'in' and lower(m.sender) = $1 and m.checks ->> 'dmarc' = 'pass')`, [t.contact, id]) : Promise.resolve(undefined),
  ]);
  if (t.confidential) await audit(c.db, me, { permission: t.permission, action: 'mail.read', objectType: 'mail', objectId: id });
  if (t.unread) await c.db.run('update mail_threads set unread = false where id = $1', [id]);
  const ids = [...new Set([...messages.map((m) => m.author_id), ...notes.map((n) => n.author_id), t.assigned_to, ...team, member?.id].filter((x): x is Id => !!x))];
  return {
    ...toThread({ ...t, unread: false, ticket_number: ticket?.number }),
    ticketId: ticket?.id as Id | undefined,
    confidential: t.confidential as boolean,
    sends: t.sends as boolean,
    member: member?.id as Id | undefined,
    team,
    messages: messages.map((m) => ({
      id: m.id as Id,
      out: m.direction === 'out',
      sender: m.sender as string,
      recipients: m.recipients as string[],
      subject: m.subject as string,
      body: m.body as string,
      fromHtml: m.from_html as boolean,
      automatic: m.automatic as boolean,
      checks: m.checks as { spf: string; dkim: string; dmarc: string } | null,
      authorId: (m.author_id ?? undefined) as Id | undefined,
      delivery: (m.delivery ?? undefined) as string | undefined,
      deliveryError: (m.delivery_error || undefined) as string | undefined,
      at: m.created_at as number,
      files: files.filter((f) => f.message_id === m.id).map((f) => ({ id: f.id as Id, name: f.name as string, type: f.type as string, size: (f.size ?? undefined) as number | undefined, allowed: attachmentAllowed(f.type, f.name, f.size) })),
    })),
    notes: notes.map((n) => ({ id: n.id as Id, authorId: (n.author_id ?? undefined) as Id | undefined, body: n.body as string, at: n.created_at as number })),
    people: await c.people.views(ids),
  };
}

/** Everybody whose role opens this mailbox. */
export async function colleagues(c: Ctx, permission: Permission): Promise<Id[]> {
  const roles = Object.entries(ROLE_PERMISSIONS).filter(([, p]) => p.includes(permission)).map(([r]) => r);
  return (await c.db.rows(`select distinct g.user_id from role_grants g join users u on u.id = g.user_id where g.role = any($1) and g.scope_kind = 'global' and g.revoked_at is null and u.status = 'active' and u.role_checked_at is not null limit 100`, [roles])).map((r) => r.user_id as Id);
}

export async function patchThread(c: Ctx, me: Me, id: Id, p: { folder?: 'inbox' | 'archive' | 'spam'; status?: 'open' | 'waiting' | 'done'; assignedTo?: Id | null; unread?: boolean }) {
  const t = await openThread(c.db, me, id);
  if (p.assignedTo && !(await colleagues(c, t.permission as Permission)).includes(p.assignedTo)) throw invalid('Diese Person hat keinen Zugang zu diesem Postfach.');
  await c.db.tx(async (q) => {
    await q.run('update mail_threads set folder = coalesce($2, folder), status = coalesce($3, status), assigned_to = case when $4 then $5 else assigned_to end, unread = coalesce($6, unread) where id = $1', [id, p.folder ?? null, p.status ?? null, p.assignedTo !== undefined, p.assignedTo ?? null, p.unread ?? null]);
    if (p.folder || p.assignedTo !== undefined || t.confidential) await audit(q, me, { permission: t.permission, action: 'mail.update', objectType: 'mail', objectId: id, diff: Object.entries(p).map(([field, after]) => ({ field, after: String(after) })) });
  });
  c.hub.toAll({ t: 'desk' }, (x) => x.team);
}

export async function addNote(c: Ctx, me: Me, id: Id, body: string) {
  await openThread(c.db, me, id);
  await c.db.run('insert into mail_notes (thread_id, author_id, body) values ($1, $2, $3)', [id, me.id, clean(body)]);
}

/* ---------------------------------------------------------------- writing */

const paragraphs = (text: string) => clean(text).trim().split(/\n{2,}/);

/** Sends as one of the mailboxes and keeps a copy in the conversation. Also used by the tickets. */
export async function sendFrom(c: Ctx, me: Me, t: Row, body: string): Promise<Id> {
  if (!c.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if (!t.sends) throw conflict('Aus diesem Postfach wird nicht geschrieben.');
  if (!validAddress(t.contact)) throw conflict('Diese Absenderadresse ist ungültig, eine Antwort ist nicht möglich.');
  if (await c.db.one('select 1 from mail_suppressions where mac = $1', [mailMac(c, t.contact)])) throw conflict('Diese Adresse nimmt keine E-Mails von uns an.');
  await throttle(c.db, `desk-send:${me.id}`, 100, 3600, 'Zu viele E-Mails in einer Stunde.');
  const box = { id: t.mailbox, name: t.box_name };
  const id = await c.db.tx(async (q) => {
    const refs = (await q.rows(`select message_id from mail_messages where thread_id = $1 and message_id is not null order by created_at desc limit 10`, [t.id])).map((r) => r.message_id as string);
    const subject = refs.length && !/^(re|aw):/i.test(t.subject) ? `Re: ${t.subject}` : t.subject;
    const msg = (await q.one(`insert into mail_messages (thread_id, direction, sender, recipients, subject, body, author_id) values ($1, 'out', $2, $3, $4, $5, $6) returning id`, [t.id, `${box.id}@${mailDomain(c.cfg)}`, [t.contact], subject, clean(body).trim(), me.id]))!;
    const out = await c.mail.add(q, {
      key: `desk:${msg.id}`,
      kind: 'reply',
      stream: 'desk',
      to: t.contact,
      from: sender(box),
      replyTo: replyAddress(c, box.id, t.reply_key),
      headers: refs.length ? { 'In-Reply-To': refs[0]!, References: [...refs].reverse().join(' ') } : undefined,
      content: { subject, title: t.subject, text: [...paragraphs(body), ...(t.signature ? [t.signature] : [])], footer: `${box.name} · ${box.id}@${mailDomain(c.cfg)}` },
    });
    await q.run('update mail_messages set outbox_id = $2 where id = $1', [msg.id, out ?? null]);
    await q.run(`update mail_threads set status = 'waiting', unread = false, last_at = now(), first_answer_at = coalesce(first_answer_at, now()), assigned_to = coalesce(assigned_to, $2) where id = $1`, [t.id, me.id]);
    await q.run('delete from mail_drafts where thread_id = $1 and author_id = $2', [t.id, me.id]);
    await audit(q, me, { permission: t.permission, action: 'mail.send', objectType: 'mail', objectId: t.id });
    return msg.id as Id;
  });
  void c.mail.kick();
  c.hub.toAll({ t: 'desk' }, (x) => x.team);
  return id;
}

export async function reply(c: Ctx, me: Me, id: Id, body: string) {
  const t = await openThread(c.db, me, id);
  // A conversation with a ticket has one history: the answer is recorded there as well.
  const ticket = await c.db.one('select id from tickets where thread_id = $1', [id]);
  await sendFrom(c, me, t, body);
  if (ticket) await c.db.tx(async (q) => {
    await q.run(`insert into ticket_entries (ticket_id, kind, author_id, body) values ($1, 'answer', $2, $3)`, [ticket.id, me.id, clean(body).trim()]);
    await q.run(`update tickets set status = 'waiting', updated_at = now(), first_answer_at = coalesce(first_answer_at, now()) where id = $1`, [ticket.id]);
  });
}

export async function compose(c: Ctx, me: Me, m: { box: string; to: string; subject: string; body: string; draftId?: Id }): Promise<{ id: Id }> {
  const box = await openBox(c, me, m.box);
  const to = m.to.trim().toLowerCase();
  if (!validAddress(to)) throw invalid('Bitte gib eine gültige E-Mail-Adresse an.', { fields: { to: 'Bitte gib eine gültige E-Mail-Adresse an.' } });
  if (!c.mail.enabled || !box.sends) throw conflict(box.sends ? 'Der E-Mail-Versand ist noch nicht eingerichtet.' : 'Aus diesem Postfach wird nicht geschrieben.');
  const t = (await c.db.one('insert into mail_threads (mailbox, subject, contact, reply_key, unread, assigned_to) values ($1, $2, $3, $4, false, $5) returning id', [box.id, cleanLine(m.subject, 300), to, newKey(), me.id]))!;
  try {
    await sendFrom(c, me, await openThread(c.db, me, t.id), m.body);
  } catch (e) {
    await c.db.run('delete from mail_threads where id = $1', [t.id]);
    throw e;
  }
  if (m.draftId) await c.db.run('delete from mail_drafts where id = $1 and author_id = $2', [m.draftId, me.id]);
  return { id: t.id };
}

export async function saveDraft(c: Ctx, me: Me, d: { id?: Id; box: string; threadId?: Id; to: string; subject: string; body: string }): Promise<{ id: Id }> {
  await openBox(c, me, d.box);
  if (d.threadId) await openThread(c.db, me, d.threadId);
  const values = [d.box, d.threadId ?? null, me.id, d.to.trim().slice(0, 254), cleanLine(d.subject, 300), clean(d.body)];
  if (d.id) {
    const r = await c.db.one('update mail_drafts set mailbox = $1, thread_id = $2, recipient = $4, subject = $5, body = $6, updated_at = now() where id = $7 and author_id = $3 returning id', [...values, d.id]);
    if (r) return { id: r.id };
  }
  return { id: (await c.db.one(`insert into mail_drafts (mailbox, thread_id, author_id, recipient, subject, body) values ($1, $2, $3, $4, $5, $6) on conflict (author_id, thread_id) where thread_id is not null do update set body = excluded.body, updated_at = now() returning id`, values))!.id };
}
export const deleteDraft = async (c: Ctx, me: Me, id: Id) => void (await c.db.run('delete from mail_drafts where id = $1 and author_id = $2', [id, me.id]));

/* ------------------------------------------------------------ attachments */

/** Fetched from Resend when somebody asks for it, never stored here. Always offered as a download. */
export async function attachment(c: Ctx, me: Me, id: Id): Promise<{ name: string; data: Buffer }> {
  const a = await c.db.one('select a.*, m.thread_id, m.provider_id as mail_id from mail_attachments a join mail_messages m on m.id = a.message_id where a.id = $1', [id]);
  if (!a) throw notFound('Diesen Anhang gibt es nicht.');
  const t = await openThread(c.db, me, a.thread_id);
  const entry = { permission: t.permission as string, action: 'mail.attachment', objectType: 'mail', objectId: a.thread_id as string };
  if (!attachmentAllowed(a.type, a.name, a.size)) await refuse(c.db, me, entry, 'Dieser Dateityp ist gesperrt');
  await throttle(c.db, `attachment:${me.id}`, 60, 3600);
  const info = await resendApi(c.cfg, 'GET', `/emails/receiving/${encodeURIComponent(a.mail_id)}/attachments/${encodeURIComponent(a.provider_id)}`).catch(() => null);
  const data = info?.ok ? ((await info.json()) as { download_url?: string }) : null;
  if (!data?.download_url) throw new AppError(410, 'gone', 'Der Anhang ist beim E-Mail-Anbieter nicht mehr vorhanden.');
  const url = new URL(data.download_url);
  // The address comes from the provider. Still: nothing inside this machine or its network.
  if (c.cfg.APP_ENV !== 'test' && (url.protocol !== 'https:' || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname) || /\.(local|internal|localhost)$/i.test(url.hostname))) throw new MailRefused('unerwartete Adresse', 'mail');
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' });
  if (!res.ok || !res.body) throw new AppError(410, 'gone', 'Der Anhang ist beim E-Mail-Anbieter nicht mehr vorhanden.');
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_ATTACHMENT) throw new AppError(413, 'too_large', 'Der Anhang ist zu groß.');
    parts.push(chunk);
  }
  await audit(c.db, me, entry);
  return { name: a.name, data: Buffer.concat(parts) };
}

/* --------------------------------------------------- settings and figures */

export async function configureBox(c: Ctx, me: Me, id: string, p: { name?: string; purpose?: string; autoReply?: boolean; autoText?: string; signature?: string }) {
  await requirePermission(c.db, me, 'mail.manage', { action: 'mailbox.update', objectType: 'mailbox', objectId: id });
  await c.db.tx(async (q) => {
    const b = await q.one('select * from mailboxes where id = $1 for update', [id]);
    if (!b) throw notFound('Dieses Postfach gibt es nicht.');
    const text = p.autoText === undefined ? b.auto_text : clean(p.autoText).trim();
    if ((p.autoReply ?? b.auto_reply) && !text) throw invalid('Für die Eingangsbestätigung fehlt ein Text.', { fields: { autoText: 'Bitte schreibe einen Text.' } });
    await q.run('update mailboxes set name = coalesce($2, name), purpose = coalesce($3, purpose), auto_reply = coalesce($4, auto_reply), auto_text = $5, signature = coalesce($6, signature) where id = $1', [id, p.name ?? null, p.purpose ?? null, p.autoReply ?? null, text, p.signature === undefined ? null : clean(p.signature).trim()]);
    await audit(q, me, { permission: 'mail.manage', action: 'mailbox.update', objectType: 'mailbox', objectId: id });
  });
}

/** After a bounce or complaint nothing goes to an address any more, not even a link for the password. A person can lift that. */
export async function releaseAddress(c: Ctx, me: Me, address: string, reason: string) {
  const entry = { action: 'mail.release-address', objectType: 'mail', objectId: mailHint(address) };
  await requirePermission(c.db, me, 'mail.manage', entry);
  await c.db.tx(async (q) => {
    if (!(await q.run('delete from mail_suppressions where mac = $1', [mailMac(c, address)]))) throw notFound('Diese Adresse ist nicht gesperrt.');
    await audit(q, me, { ...entry, permission: 'mail.manage', reason });
  });
}

/** How much arrives where and how long people wait. Without addresses. */
export async function deskFigures(c: Ctx, me: Me) {
  const boxes = await allowed(c, me);
  if (!boxes.length) throw forbidden();
  const rows = await c.db.rows(
    `select t.mailbox, count(*) filter (where m.direction = 'in' and not m.automatic) as received, count(*) filter (where m.direction = 'out') as sent
       from mail_messages m join mail_threads t on t.id = m.thread_id where m.created_at > now() - interval '30 days' and t.mailbox = any($1) and t.folder <> 'spam' group by t.mailbox`,
    [boxes.map((b) => b.id)],
  );
  const wait = await c.db.rows(`select mailbox, percentile_cont(0.5) within group (order by extract(epoch from first_answer_at - created_at) / 3600) as hours from mail_threads where first_answer_at is not null and created_at > now() - interval '90 days' and mailbox = any($1) and exists (select 1 from mail_messages m where m.thread_id = mail_threads.id and m.direction = 'in') group by mailbox`, [boxes.map((b) => b.id)]);
  return boxes.map((b) => {
    const r = rows.find((x) => x.mailbox === b.id);
    const h = wait.find((x) => x.mailbox === b.id)?.hours as number | undefined;
    return { id: b.id as string, name: b.name as string, received: (r?.received ?? 0) as number, sent: (r?.sent ?? 0) as number, answerHours: h === undefined ? undefined : Math.round(h * 10) / 10 };
  });
}

/** Turns a mail from any mailbox into a ticket, for whoever may work on tickets. Confidential ones stay where they are. */
export async function makeTicket(c: Ctx, me: Me, id: Id): Promise<{ id: Id }> {
  const t = await openThread(c.db, me, id);
  const entry = { action: 'ticket.from-mail', objectType: 'mail', objectId: id };
  await requirePermission(c.db, me, 'support.handle', entry);
  if (t.confidential) await refuse(c.db, me, { ...entry, permission: 'support.handle' }, 'Vertrauliche Post wird kein Ticket');
  if (await c.db.one('select 1 from tickets where thread_id = $1', [id])) throw conflict('Dazu gibt es schon ein Ticket.');
  const first = await c.db.one(`select body from mail_messages where thread_id = $1 and direction = 'in' order by created_at limit 1`, [id]);
  await c.db.tx(async (q) => {
    await openFromMail(q, id, t.subject, first?.body ?? '');
    await audit(q, me, { ...entry, permission: 'support.handle' });
  });
  return { id: (await c.db.one('select id from tickets where thread_id = $1', [id]))!.id };
}

/** Old conversations go. Whole threads, counted from the last message. */
export const tidyMail = async (c: Ctx) => {
  await c.db.run(`delete from mail_events where received_at < now() - interval '30 days'`);
  await c.db.run(`delete from mail_outbox where created_at < now() - interval '90 days' and newsletter_id is null and status not in ('queued', 'sending')`);
  await c.db.run(`delete from mail_outbox where created_at < now() - interval '400 days'`);
  await c.db.run(`delete from mail_threads where folder = 'spam' and last_at < now() - interval '30 days'`);
  return c.db.run('delete from mail_threads where last_at < now() - make_interval(days => $1)', [c.cfg.MAIL_RETENTION_DAYS]);
};
