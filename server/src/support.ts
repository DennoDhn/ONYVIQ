import type { Permission } from '../../src/domain/permissions';
import { SUPPORT_CATEGORIES, type SupportCategory, type TicketPriority } from '../../src/domain/support';
import type { Id } from '../../src/domain/types';
import { sanitizePrefs } from '../../src/domain/prefs';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { templates } from './mailTemplates';
import { clean, cleanLine } from './mailText';
import { sendFrom } from './mailroom';
import { note, ring } from './notices';
import { may, type Me } from './session';
import { throttle } from './throttle';

/** Requests to the team with one history, whether they came from the app or by mail. */

const NEEDS: Partial<Record<SupportCategory, Permission>> = { privacy: 'mail.privacy', security: 'mail.security', moderation: 'mail.moderation' };
const permissionFor = (category: string): Permission => NEEDS[category as SupportCategory] ?? 'support.handle';
/** Categories somebody may work on. Data protection and security are not part of ordinary support. */
const readable = (me: Me) => SUPPORT_CATEGORIES.map((x) => x.id).filter((x) => may(me, permissionFor(x)));
const REOPEN_DAYS = 30;

const toTicket = (r: Row) => ({
  id: r.id as Id,
  number: r.number as number,
  category: r.category as SupportCategory,
  priority: r.priority as TicketPriority,
  status: r.status as 'open' | 'waiting' | 'closed',
  subject: r.subject as string,
  createdAt: r.created_at as number,
  updatedAt: r.updated_at as number,
  closedAt: (r.closed_at ?? undefined) as number | undefined,
});
const entry = (q: Q, ticket: Id, kind: string, author: Id | null, body: string) => q.run('insert into ticket_entries (ticket_id, kind, author_id, body) values ($1, $2, $3, $4)', [ticket, kind, author, clean(body).trim().slice(0, 20_000)]);
const desk = (c: Ctx) => c.hub.toAll({ t: 'desk' }, (x) => x.team);

/* ----------------------------------------------------------------- member */

export async function create(c: Ctx, me: Me, t: { category: SupportCategory; subject: string; body: string }): Promise<{ id: Id; number: number }> {
  await throttle(c.db, `ticket:${me.id}`, 5, 86_400, 'Heute sind keine weiteren Anfragen möglich. Bitte ergänze eine bestehende.');
  const r = await c.db.tx(async (q) => {
    const x = (await q.one('insert into tickets (user_id, category, priority, subject) values ($1, $2, $3, $4) returning id, number', [me.id, t.category, t.category === 'security' ? 'high' : 'normal', cleanLine(t.subject, 200)]))!;
    await entry(q, x.id, 'question', me.id, t.body);
    return x;
  });
  desk(c);
  return { id: r.id, number: r.number };
}

export const mine = async (c: Ctx, me: Me) => (await c.db.rows('select * from tickets where user_id = $1 order by updated_at desc limit 50', [me.id])).map(toTicket);

async function own(q: Q, me: Me, id: Id) {
  const t = await q.one('select * from tickets where id = $1 and user_id = $2 for update', [id, me.id]);
  if (!t) throw notFound('Diese Anfrage gibt es nicht.');
  return t;
}
/** The other side sees „Team“, never who answered and never an internal note. */
export async function read(c: Ctx, me: Me, id: Id) {
  const t = await c.db.one('select * from tickets where id = $1 and user_id = $2', [id, me.id]);
  if (!t) throw notFound('Diese Anfrage gibt es nicht.');
  const entries = await c.db.rows(`select id, kind, body, created_at from ticket_entries where ticket_id = $1 and kind in ('question', 'answer') order by id`, [id]);
  return { ...toTicket(t), canReopen: t.status === 'closed' && t.closed_at > Date.now() - REOPEN_DAYS * 86_400_000, entries: entries.map((e) => ({ id: e.id as number, team: e.kind === 'answer', body: e.body as string, at: e.created_at as number })) };
}
export async function add(c: Ctx, me: Me, id: Id, body: string) {
  await throttle(c.db, `ticket-add:${me.id}`, 30, 86_400);
  await c.db.tx(async (q) => {
    const t = await own(q, me, id);
    if (t.status === 'closed' && t.closed_at < Date.now() - REOPEN_DAYS * 86_400_000) throw conflict('Diese Anfrage ist schon länger geschlossen. Bitte stelle eine neue.');
    await entry(q, id, 'question', me.id, body);
    await q.run(`update tickets set status = 'open', updated_at = now(), closed_at = null, reopened = reopened + case when status = 'closed' then 1 else 0 end where id = $1`, [id]);
  });
  desk(c);
}
export async function close(c: Ctx, me: Me, id: Id) {
  await c.db.tx(async (q) => {
    const t = await own(q, me, id);
    if (t.status === 'closed') return;
    await q.run(`update tickets set status = 'closed', closed_at = now(), updated_at = now() where id = $1`, [id]);
    await entry(q, id, 'event', null, 'Von der anfragenden Person geschlossen');
  });
  desk(c);
}

/* ---------------------------------------------------------------- by mail */

/** A new conversation in the support mailbox. The sender is not matched to an account: an address can be forged. */
export async function openFromMail(q: Q, threadId: Id, subject: string, body: string): Promise<number> {
  const t = (await q.one(`insert into tickets (thread_id, category, subject, by_mail) values ($1, 'other', $2, true) on conflict (thread_id) do update set updated_at = now() returning id, number`, [threadId, cleanLine(subject, 200) || 'Ohne Betreff']))!;
  await entry(q, t.id, 'question', null, body || 'Ohne Text');
  return t.number;
}
export async function replyFromMail(q: Q, threadId: Id, body: string): Promise<number | undefined> {
  const t = await q.one(`update tickets set reopened = reopened + case when status = 'closed' then 1 else 0 end, status = 'open', closed_at = null, updated_at = now() where thread_id = $1 returning id, number`, [threadId]);
  if (t) await entry(q, t.id, 'question', null, body || 'Ohne Text');
  return t?.number;
}

/* ------------------------------------------------------------------- team */

export interface TicketQuery {
  status: 'active' | 'open' | 'waiting' | 'closed';
  category?: SupportCategory;
  assigned?: 'me' | 'nobody';
  q?: string;
  before?: number;
}
export async function queue(c: Ctx, me: Me, f: TicketQuery) {
  const cats = readable(me);
  if (!cats.length) throw forbidden();
  const number = /^(?:ony-?)?(\d{1,9})$/i.exec(f.q ?? '')?.[1];
  const rows = await c.db.rows(
    `select t.* from tickets t where t.category = any($1) and (case $2 when 'active' then t.status <> 'closed' else t.status = $2 end) and ($3::text is null or t.category = $3)
       and ($4::text is null or t.assigned_to is not distinct from (case when $4 = 'me' then $5::uuid end))
       and ($6::text is null or t.number = $7 or t.subject ilike $6) and ($8::float8 is null or t.updated_at < to_timestamp($8 / 1000.0))
     order by case when $2 = 'closed' then 0 else array_position(array['urgent', 'high', 'normal', 'low'], t.priority) end, t.updated_at desc limit 41`,
    [cats, f.status, f.category ?? null, f.assigned ?? null, me.id, f.q ? `%${f.q.replace(/[\\%_]/g, '\\$&')}%` : null, number ?? null, f.status === 'closed' ? (f.before ?? null) : null],
  );
  const items = rows.slice(0, 40).map((r) => ({ ...toTicket(r), byMail: r.by_mail as boolean, userId: (r.user_id ?? undefined) as Id | undefined, assignedTo: (r.assigned_to ?? undefined) as Id | undefined }));
  return { items, more: rows.length > 40, categories: cats, people: await c.people.views(items.flatMap((i) => [i.userId, i.assignedTo]).filter((x): x is Id => !!x)) };
}

async function forTeam(q: Q, me: Me, id: Id, lock = false) {
  const t = await q.one(`select * from tickets where id = $1${lock ? ' for update' : ''}`, [id]);
  if (!t || !may(me, permissionFor(t.category))) throw notFound('Diese Anfrage gibt es nicht.');
  return t;
}

export async function detail(c: Ctx, me: Me, id: Id) {
  const t = await forTeam(c.db, me, id);
  const [entries, thread, others] = await Promise.all([
    c.db.rows('select * from ticket_entries where ticket_id = $1 order by id', [id]),
    t.thread_id ? c.db.one('select id, contact, contact_name from mail_threads where id = $1', [t.thread_id]) : Promise.resolve(undefined),
    t.user_id ? c.db.one('select count(*) as n from tickets where user_id = $1 and id <> $2', [t.user_id, id]) : Promise.resolve(undefined),
  ]);
  if (NEEDS[t.category as SupportCategory]) await audit(c.db, me, { permission: permissionFor(t.category), action: 'ticket.read', objectType: 'ticket', objectId: String(t.number) });
  return {
    ...toTicket(t),
    byMail: t.by_mail as boolean,
    userId: (t.user_id ?? undefined) as Id | undefined,
    assignedTo: (t.assigned_to ?? undefined) as Id | undefined,
    contact: thread ? { address: thread.contact as string, name: thread.contact_name as string, threadId: thread.id as Id } : undefined,
    others: (others?.n ?? 0) as number,
    categories: readable(me),
    entries: entries.map((e) => ({ id: e.id as number, kind: e.kind as 'question' | 'answer' | 'note' | 'event', authorId: (e.author_id ?? undefined) as Id | undefined, body: e.body as string, at: e.created_at as number })),
    people: await c.people.views([...new Set([t.user_id, t.assigned_to, ...entries.map((e) => e.author_id)].filter((x): x is Id => !!x))]),
  };
}

/** Tells the member that something changed. The text says that, not what. */
async function inform(c: Ctx, t: Row, entryKey: string) {
  if (!t.user_id) return;
  await note(c.db, t.user_id, { kind: 'ticket', text: `Neue Antwort zu deiner Anfrage ONY-${t.number}`, url: '/support' });
  ring(c, t.user_id);
  void c.push.notify(t.user_id, 'support', undefined, '#/support').catch((e: Error) => c.log.warn({ err: e.message }, 'push failed'));
  const u = await c.db.one(`select u.email, p.prefs from users u join profiles p on p.user_id = u.id where u.id = $1 and u.status <> 'deleted' and u.email_verified_at is not null`, [t.user_id]);
  if (u && sanitizePrefs(u.prefs).mailTickets) await c.mail.post({ key: `ticket:${t.id}:${entryKey}`, kind: 'ticket', to: u.email, userId: t.user_id, content: templates.ticket(t.number, c.cfg.APP_ORIGIN) });
}

export async function answer(c: Ctx, me: Me, id: Id, body: string, then: 'waiting' | 'closed') {
  const t = await forTeam(c.db, me, id);
  if (t.thread_id) {
    const th = await c.db.one('select t.*, b.name as box_name, b.sends, b.signature, b.permission, b.confidential from mail_threads t join mailboxes b on b.id = t.mailbox where t.id = $1', [t.thread_id]);
    if (th) await sendFrom(c, me, th, body);
  } else if (t.by_mail) throw conflict('Das E-Mail-Gespräch dazu ist schon gelöscht. Eine Antwort ist nicht mehr möglich.');
  const key = await c.db.tx(async (q) => {
    await entry(q, id, 'answer', me.id, body);
    await q.run(`update tickets set status = $2, closed_at = case when $2 = 'closed' then now() end, updated_at = now(), first_answer_at = coalesce(first_answer_at, now()), assigned_to = coalesce(assigned_to, $3) where id = $1`, [id, then, me.id]);
    await audit(q, me, { permission: permissionFor(t.category), action: 'ticket.answer', objectType: 'ticket', objectId: String(t.number) });
    return String((await q.one('select max(id) as id from ticket_entries where ticket_id = $1', [id]))!.id);
  });
  await inform(c, t, key);
  desk(c);
}

export async function addNote(c: Ctx, me: Me, id: Id, body: string) {
  await forTeam(c.db, me, id);
  await entry(c.db, id, 'note', me.id, body);
}

const WORDS: Record<string, string> = { open: 'Offen', waiting: 'Wartet auf Antwort', closed: 'Geschlossen', low: 'Niedrig', normal: 'Normal', high: 'Hoch', urgent: 'Dringend' };
export async function update(c: Ctx, me: Me, id: Id, p: { status?: 'open' | 'waiting' | 'closed'; priority?: TicketPriority; category?: SupportCategory; assignedTo?: Id | null }) {
  await c.db.tx(async (q) => {
    const t = await forTeam(q, me, id, true);
    if (p.assignedTo && !(await deskOf(c, permissionFor(p.category ?? t.category))).includes(p.assignedTo)) throw invalid('Diese Person darf diese Anfrage nicht bearbeiten.');
    const steps: string[] = [];
    if (p.status && p.status !== t.status) steps.push(`Status: ${WORDS[p.status]}`);
    if (p.priority && p.priority !== t.priority) steps.push(`Priorität: ${WORDS[p.priority]}`);
    if (p.category && p.category !== t.category) steps.push(`Bereich: ${SUPPORT_CATEGORIES.find((x) => x.id === p.category)!.label}`);
    if (p.assignedTo !== undefined && p.assignedTo !== t.assigned_to) steps.push(p.assignedTo ? 'Zuständigkeit geändert' : 'Zuständigkeit aufgehoben');
    if (!steps.length) return;
    // Handed to an area with other people: whoever worked on it so far may not be one of them.
    const moved = !!p.category && permissionFor(p.category) !== permissionFor(t.category);
    await q.run(
      `update tickets set status = coalesce($2, status), closed_at = case when $2 = 'closed' then coalesce(closed_at, now()) when $2 is null then closed_at end, priority = coalesce($3, priority), category = coalesce($4, category),
         assigned_to = case when $5 then $6 when $7 then null else assigned_to end, reopened = reopened + case when status = 'closed' and $2 in ('open', 'waiting') then 1 else 0 end, updated_at = now() where id = $1`,
      [id, p.status ?? null, p.priority ?? null, p.category ?? null, p.assignedTo !== undefined, p.assignedTo ?? null, moved],
    );
    await entry(q, id, 'event', me.id, steps.join(' · '));
    await audit(q, me, { permission: permissionFor(t.category), action: 'ticket.update', objectType: 'ticket', objectId: String(t.number), reason: steps.join(' · ') });
  });
  desk(c);
}
const deskOf = async (c: Ctx, p: Permission) => (await import('./mailroom')).colleagues(c, p);

/** Times and recurring topics of the last 90 days. Words come from subjects only and need at least three requests. */
export async function figures(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'support.handle', { action: 'ticket.figures', objectType: 'ticket', objectId: '*' });
  const cats = readable(me);
  const [sum, byCategory, subjects] = await Promise.all([
    c.db.one(
      `select count(*) filter (where status <> 'closed') as open, count(*) filter (where status = 'open' and first_answer_at is null) as unanswered, count(*) filter (where created_at > now() - interval '30 days') as month,
         percentile_cont(0.5) within group (order by extract(epoch from first_answer_at - created_at) / 3600) filter (where first_answer_at is not null and created_at > now() - interval '90 days') as first_hours,
         percentile_cont(0.5) within group (order by extract(epoch from closed_at - created_at) / 3600) filter (where closed_at is not null and created_at > now() - interval '90 days') as close_hours,
         count(*) filter (where reopened > 0 and created_at > now() - interval '90 days') as reopened from tickets where category = any($1)`,
      [cats],
    ),
    c.db.rows(`select category, count(*) filter (where created_at > now() - interval '30 days') as now, count(*) filter (where created_at <= now() - interval '30 days' and created_at > now() - interval '60 days') as before from tickets where category = any($1) group by category`, [cats]),
    c.db.rows(`select subject from tickets where category = any($1) and created_at > now() - interval '90 days' order by created_at desc limit 2000`, [cats]),
  ]);
  return {
    open: sum!.open as number,
    unanswered: sum!.unanswered as number,
    month: sum!.month as number,
    reopened: sum!.reopened as number,
    firstAnswerHours: sum!.first_hours === null ? undefined : Math.round((sum!.first_hours as number) * 10) / 10,
    closeHours: sum!.close_hours === null ? undefined : Math.round((sum!.close_hours as number) * 10) / 10,
    categories: byCategory.map((r) => ({ category: r.category as SupportCategory, now: r.now as number, before: r.before as number })),
    words: frequent(subjects.map((r) => r.subject as string)),
  };
}

const FILLER = new Set('nicht mehr kann mich mein meine meinen meiner eine einen einer habe haben beim wird werden oder aber auch diese dieser dieses geht frage hilfe bitte problem onyviq kein keine nach wenn sich ohne betreff über'.split(' '));
export function frequent(texts: string[]): { word: string; n: number }[] {
  const n = new Map<string, number>();
  for (const t of texts) for (const w of new Set(t.toLowerCase().match(/[a-zäöüß]{4,30}/g) ?? [])) if (!FILLER.has(w)) n.set(w, (n.get(w) ?? 0) + 1);
  return [...n].filter(([, x]) => x >= 3).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word, x]) => ({ word, n: x }));
}

export const tidyTickets = (c: Ctx) => c.db.run(`delete from tickets where status = 'closed' and closed_at < now() - make_interval(days => $1)`, [c.cfg.TICKET_RETENTION_DAYS]);
