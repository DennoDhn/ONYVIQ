import { similarity, WISH_STATUS, type WishKind, type WishStatus } from '../../src/domain/support';
import type { Id } from '../../src/domain/types';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, forbidden, notFound } from './errors';
import { clean, cleanLine } from './mailText';
import { note, ring } from './notices';
import { may, type Me } from './session';
import { throttle } from './throttle';

/**
 * What members want. A wish becomes visible to others after the team has looked at it, so the list
 * cannot be used to publish something. One person, one vote, and only with an account that is not brand new.
 */

const MIN_AGE_HOURS = 48;
const OPEN = ['open', 'planned', 'progress'];
const LISTED = [...OPEN, 'done', 'declined'];

const SELECT = `select w.*, (select count(*) from wish_votes v where v.wish_id = w.id) as votes, exists (select 1 from wish_votes v where v.wish_id = w.id and v.user_id = $1) as voted from wishes w`;
const toWish = (r: Row, me: Me) => ({
  id: r.id as Id,
  number: r.number as number,
  kind: r.kind as WishKind,
  title: r.title as string,
  body: r.body as string,
  status: r.status as WishStatus,
  answer: r.answer as string,
  votes: r.votes as number,
  voted: r.voted as boolean,
  mine: r.user_id === me.id,
  mergedInto: (r.merged_into ?? undefined) as Id | undefined,
  createdAt: r.created_at as number,
  updatedAt: r.updated_at as number,
});

export async function list(c: Ctx, me: Me, f: { show: 'open' | 'done' | 'mine'; sort: 'votes' | 'new' }) {
  const where = f.show === 'mine' ? 'w.user_id = $1' : `w.status = any($2)`;
  const states = f.show === 'done' ? ['done', 'declined'] : OPEN;
  const rows = await c.db.rows(`${SELECT} where ${where} order by ${f.sort === 'votes' && f.show !== 'mine' ? 'votes desc,' : ''} w.created_at desc limit 200`, f.show === 'mine' ? [me.id] : [me.id, states]);
  return rows.map((r) => toWish(r, me));
}

export async function similar(c: Ctx, me: Me, title: string) {
  const rows = await c.db.rows(`${SELECT} where w.status = any($2) order by w.updated_at desc limit 500`, [me.id, OPEN]);
  return rows.map((r) => ({ r, s: similarity(title, r.title) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => toWish(x.r, me));
}

export async function create(c: Ctx, me: Me, w: { kind: WishKind; title: string; body: string }): Promise<{ id: Id }> {
  await throttle(c.db, `wish:${me.id}`, 3, 86_400, 'Heute sind keine weiteren Vorschläge möglich.');
  const title = cleanLine(w.title, 100);
  if (await c.db.one(`select 1 from wishes where user_id = $1 and lower(title) = lower($2) and status <> 'declined'`, [me.id, title])) throw conflict('Diesen Vorschlag hast du schon eingereicht.');
  const r = await c.db.tx(async (q) => {
    const x = (await q.one('insert into wishes (user_id, kind, title, body) values ($1, $2, $3, $4) returning id', [me.id, w.kind, title, clean(w.body).trim()]))!;
    await q.run('insert into wish_votes (wish_id, user_id) values ($1, $2)', [x.id, me.id]);
    return x;
  });
  c.hub.toAll({ t: 'desk' }, (x) => x.team);
  return { id: r.id };
}

export async function vote(c: Ctx, me: Me, id: Id, on: boolean) {
  const w = await c.db.one('select status, user_id from wishes where id = $1', [id]);
  if (!w || !LISTED.includes(w.status)) throw notFound('Diesen Vorschlag gibt es nicht.');
  if (!OPEN.includes(w.status)) throw conflict('Darüber wird nicht mehr abgestimmt.');
  if (me.row.created_at > Date.now() - MIN_AGE_HOURS * 3_600_000) throw forbidden('Abstimmen kannst du, sobald dein Konto zwei Tage alt ist.', 'too_new');
  await throttle(c.db, `wish-vote:${me.id}`, 60, 3600);
  if (on) await c.db.run('insert into wish_votes (wish_id, user_id) values ($1, $2) on conflict do nothing', [id, me.id]);
  else await c.db.run('delete from wish_votes where wish_id = $1 and user_id = $2', [id, me.id]);
}

/** A wish nobody has decided about yet can be taken back. */
export async function withdraw(c: Ctx, me: Me, id: Id) {
  if (!(await c.db.run(`delete from wishes w where id = $1 and user_id = $2 and (status = 'new' or (status = 'open' and not exists (select 1 from wish_votes v where v.wish_id = w.id and v.user_id <> $2)))`, [id, me.id]))) throw conflict('Dieser Vorschlag wird schon von anderen unterstützt.');
}

/* ------------------------------------------------------------------- team */

const need = (c: Ctx, me: Me, action: string, id = '*') => requirePermission(c.db, me, 'wish.manage', { action, objectType: 'wish', objectId: id });

export async function all(c: Ctx, me: Me, status: WishStatus | 'active') {
  await need(c, me, 'wish.list');
  const rows = await c.db.rows(`${SELECT} where w.status = any($2) order by (w.status = 'new') desc, w.priority desc, votes desc, w.created_at desc limit 300`, [me.id, status === 'active' ? ['new', ...OPEN] : [status]]);
  const open = rows.filter((r) => ['new', ...OPEN].includes(r.status));
  return {
    items: rows.map((r) => ({
      ...toWish(r, me),
      priority: r.priority as number,
      authorId: (r.user_id ?? undefined) as Id | undefined,
      similar: open.filter((o) => o.id !== r.id && similarity(o.title, r.title) >= 0.6).slice(0, 3).map((o) => ({ id: o.id as Id, title: o.title as string })),
    })),
    people: await c.people.views([...new Set(rows.map((r) => r.user_id as Id | null).filter((x): x is Id => !!x))]),
  };
}

async function tellAll(q: Q, wish: Row, text: string, everyone: boolean): Promise<Id[]> {
  const ids = (await q.rows(`select user_id from wish_votes where wish_id = $1 and ($2 or user_id = $3) limit 5000`, [wish.id, everyone, wish.user_id])).map((r) => r.user_id as Id);
  const targets = [...new Set([...(wish.user_id ? [wish.user_id as Id] : []), ...ids])];
  for (const id of targets) await note(q, id, { kind: 'wish', text, url: '/wishes' });
  return targets;
}

export async function decide(c: Ctx, me: Me, id: Id, d: { status: Exclude<WishStatus, 'new' | 'merged'>; answer?: string; priority?: number; title?: string }) {
  await need(c, me, 'wish.decide', id);
  const told = await c.db.tx(async (q) => {
    const w = await q.one('select * from wishes where id = $1 for update', [id]);
    if (!w || w.status === 'merged') throw notFound('Diesen Vorschlag gibt es nicht.');
    const text = d.answer === undefined ? (w.answer as string) : clean(d.answer).trim();
    if (d.status === 'declined' && text.length < 8) throw conflict('Bitte begründe die Ablehnung.');
    await q.run('update wishes set status = $2, answer = $3, priority = coalesce($4, priority), title = coalesce($5, title), handled_by = $6, updated_at = now() where id = $1', [id, d.status, text, d.priority ?? null, d.title ? cleanLine(d.title, 100) : null, me.id]);
    await audit(q, me, { permission: 'wish.manage', action: 'wish.decide', objectType: 'wish', objectId: String(w.number), diff: [{ field: 'status', before: w.status, after: d.status }] });
    if (d.status === w.status && text === w.answer) return [];
    return tellAll(q, w, `Dein Vorschlag „${w.title}“: ${d.status === w.status ? 'neue Antwort vom Team' : WISH_STATUS[d.status]}`, d.status !== 'open');
  });
  for (const u of told) ring(c, u);
}

/** Joins two wishes. Everybody who voted for one of them has one vote for the remaining one. */
export async function merge(c: Ctx, me: Me, id: Id, into: Id) {
  await need(c, me, 'wish.merge', id);
  if (id === into) throw conflict('Bitte wähle einen anderen Vorschlag.');
  const told = await c.db.tx(async (q) => {
    const both = await q.rows('select * from wishes where id = any($1) order by id for update', [[id, into]]);
    const [from, to] = [both.find((x) => x.id === id), both.find((x) => x.id === into)];
    if (!from || !to || from.status === 'merged' || ![...OPEN, 'new'].includes(to.status)) throw notFound('Diesen Vorschlag gibt es nicht.');
    await q.run('insert into wish_votes (wish_id, user_id, created_at) select $2, user_id, created_at from wish_votes where wish_id = $1 on conflict do nothing', [id, into]);
    const t = await tellAll(q, from, `Dein Vorschlag „${from.title}“ wurde mit „${to.title}“ zusammengeführt`, false);
    await q.run('delete from wish_votes where wish_id = $1', [id]);
    await q.run(`update wishes set status = 'merged', merged_into = $2, handled_by = $3, updated_at = now() where id = $1`, [id, into, me.id]);
    await audit(q, me, { permission: 'wish.manage', action: 'wish.merge', objectType: 'wish', objectId: String(from.number), reason: `In ${to.number}` });
    return t;
  });
  for (const u of told) ring(c, u);
}

export const mayManage = (me: Me) => may(me, 'wish.manage');
