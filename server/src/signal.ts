import { signalProblem, type SignalInput, type SignalItem, type SignalKind, type SignalStatus } from '../../src/domain/signal';
import type { Permission } from '../../src/domain/permissions';
import type { Id } from '../../src/domain/types';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, invalid, notFound } from './errors';
import { may, type Me } from './session';

/** Signal module (feature flag `signal`, off by default). Rules: see `src/domain/signal.ts`. */

const toItem = (r: Row, internal: boolean): SignalItem => ({
  id: r.id,
  kind: r.kind,
  status: r.status,
  title: r.title,
  body: r.body,
  region: r.region ?? undefined,
  place: r.place ?? undefined,
  sources: r.sources,
  startsAt: r.starts_at ?? undefined,
  expiresAt: r.expires_at ?? undefined,
  publishedAt: r.published_at ?? undefined,
  updatedAt: r.updated_at,
  correction: r.correction ?? undefined,
  ...(internal ? { authorId: r.author_id, reviewerId: r.reviewer_id ?? undefined, reviewNote: r.review_note ?? undefined } : {}),
});

export const regions = (c: Ctx) => c.db.rows('select id, name from signal_regions order by position, name');

/** What members see. Withdrawn items stay for two days, without their text, so nobody relies on them. */
export async function feed(c: Ctx, o: { region?: string; kind?: SignalKind; before?: number }) {
  const rows = await c.db.rows(
    `select * from signal_items where (
         (status in ('published', 'corrected') and (expires_at is null or expires_at > now())) or (status = 'retracted' and updated_at > now() - interval '2 days' and published_at is not null))
       and published_at > now() - interval '60 days'
       and ($1::text is null or region = $1 or region is null) and ($2::text is null or kind = $2) and ($3::float8 is null or published_at < to_timestamp($3::float8 / 1000))
     order by published_at desc limit 31`,
    [o.region ?? null, o.kind ?? null, o.before ?? null],
  );
  return {
    regions: await regions(c),
    items: rows.slice(0, 30).map((r) => (r.status === 'retracted' ? { ...toItem(r, false), body: '', sources: [], place: undefined } : toItem(r, false))),
    more: rows.length > 30,
  };
}

const anyDesk = (me: Me) => may(me, 'article.draft') || may(me, 'article.review');

/** The editorial desk: own drafts, and everything submitted for those who check. */
export async function desk(c: Ctx, me: Me) {
  if (!anyDesk(me)) await requirePermission(c.db, me, 'article.draft', { action: 'signal.desk', objectType: 'signal', objectId: '*' });
  const reviews = may(me, 'article.review') || may(me, 'article.publish');
  const rows = await c.db.rows(
    `select * from signal_items where author_id = $1 or ($2 and status <> 'draft') order by array_position(array['review', 'draft', 'published', 'corrected', 'retracted'], status), updated_at desc limit 100`,
    [me.id, reviews],
  );
  return { items: rows.map((r) => toItem(r, true)), regions: await regions(c), publish: may(me, 'article.publish'), people: await c.people.views(rows.flatMap((r) => [r.author_id, r.reviewer_id]).filter(Boolean)) };
}

const columns = (i: SignalInput) => [i.kind, i.title.trim(), i.body.trim(), i.region ?? null, i.place?.trim() || null, JSON.stringify(i.sources.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), ...(s.url ? { url: s.url } : {}) }))), i.startsAt ?? null, i.expiresAt ?? null];
const time = (n: number) => `to_timestamp($${n}::float8 / 1000)`;

async function assertRegion(q: Q, region?: string) {
  if (region && !(await q.one('select 1 from signal_regions where id = $1', [region]))) throw invalid('Diese Region gibt es nicht.');
}

export async function saveDraft(c: Ctx, me: Me, input: SignalInput, id?: Id): Promise<{ id: Id }> {
  const entry = { action: id ? 'signal.edit' : 'signal.draft', objectType: 'signal', objectId: id ?? input.title };
  await requirePermission(c.db, me, 'article.draft', entry);
  await assertRegion(c.db, input.region);
  if (!id) {
    const { n } = (await c.db.one(`select count(*) as n from signal_items where author_id = $1 and status in ('draft', 'review')`, [me.id]))!;
    if (n >= 50) throw conflict('Du hast schon 50 offene Entwürfe.');
    const r = await c.db.one(`insert into signal_items (kind, title, body, region, place, sources, starts_at, expires_at, author_id) values ($1, $2, $3, $4, $5, $6, ${time(7)}, ${time(8)}, $9) returning id`, [...columns(input), me.id]);
    return { id: r!.id };
  }
  const n = await c.db.run(
    `update signal_items set kind = $1, title = $2, body = $3, region = $4, place = $5, sources = $6, starts_at = ${time(7)}, expires_at = ${time(8)}, status = 'draft', updated_at = now()
      where id = $9 and author_id = $10 and status in ('draft', 'review')`,
    [...columns(input), id, me.id],
  );
  if (!n) throw conflict('Nur eigene, noch nicht veröffentlichte Einträge lassen sich bearbeiten.');
  return { id };
}

const asInput = (r: Row): SignalInput => ({ kind: r.kind, title: r.title, body: r.body, region: r.region ?? undefined, place: r.place ?? undefined, sources: r.sources, startsAt: r.starts_at ?? undefined, expiresAt: r.expires_at ?? undefined });

type Step = 'submit' | 'publish' | 'return' | 'correct' | 'retract' | 'discard';
const NEEDS: Record<Step, Permission> = { submit: 'article.draft', publish: 'article.publish', return: 'article.review', correct: 'article.publish', retract: 'article.publish', discard: 'article.draft' };
const FROM: Record<Step, SignalStatus[]> = { submit: ['draft'], publish: ['review'], return: ['review'], correct: ['published', 'corrected'], retract: ['published', 'corrected'], discard: ['draft', 'review'] };

export async function step(c: Ctx, me: Me, id: Id, what: Step, input: { reason?: string; body?: string }) {
  const entry = { permission: NEEDS[what], action: `signal.${what}`, objectType: 'signal', objectId: id, reason: input.reason };
  await requirePermission(c.db, me, NEEDS[what], entry);
  const r = await c.db.one('select * from signal_items where id = $1', [id]);
  const own = r?.author_id === me.id;
  if (!r || ((what === 'submit' || what === 'discard') && !own)) throw notFound('Diesen Eintrag gibt es nicht.');
  // Two people for everything that becomes visible. Taking something back must never have to wait.
  if (own && ['publish', 'return', 'correct'].includes(what)) await refuse(c.db, me, entry, 'Eigene Einträge prüft eine andere Person');
  if (!FROM[what].includes(r.status)) throw conflict('Der Eintrag hat sich inzwischen geändert.');
  if (what !== 'submit' && what !== 'publish' && what !== 'discard' && (input.reason?.trim().length ?? 0) < 8) throw invalid('Bitte begründe die Entscheidung (mindestens 8 Zeichen).');
  if (what === 'submit' || what === 'publish') {
    const problem = signalProblem(asInput(r));
    if (problem) throw invalid(problem);
  }
  if (what === 'correct' && (input.body?.trim().length ?? 0) < 20) throw invalid('Der Text ist zu kurz.');
  await c.db.tx(async (q) => {
    const locked = await q.one('select status, updated_at from signal_items where id = $1 for update', [id]);
    if (!locked || locked.status !== r.status || locked.updated_at !== r.updated_at) throw conflict('Der Eintrag hat sich inzwischen geändert.');
    if (what === 'discard') await q.run('delete from signal_items where id = $1', [id]);
    else if (what === 'submit') await q.run(`update signal_items set status = 'review', review_note = null, updated_at = now() where id = $1`, [id]);
    else if (what === 'return') await q.run(`update signal_items set status = 'draft', review_note = $2, updated_at = now() where id = $1`, [id, input.reason]);
    else if (what === 'publish') await q.run(`update signal_items set status = 'published', reviewer_id = $2, published_at = now(), updated_at = now() where id = $1`, [id, me.id]);
    else if (what === 'correct') await q.run(`update signal_items set status = 'corrected', reviewer_id = $2, body = $3, correction = $4, updated_at = now() where id = $1`, [id, me.id, input.body!.trim(), input.reason]);
    else await q.run(`update signal_items set status = 'retracted', correction = $2, updated_at = now() where id = $1`, [id, input.reason]);
    await audit(q, me, entry);
  });
  if (['publish', 'correct', 'retract'].includes(what)) c.hub.toAll({ t: 'signal' });
}

export async function saveRegions(c: Ctx, me: Me, list: { id: string; name: string }[]) {
  const entry = { permission: 'article.publish' as const, action: 'signal.regions', objectType: 'signal', objectId: 'regions', diff: [{ field: 'regions', after: list.map((r) => r.name).join(', ') }] };
  await requirePermission(c.db, me, 'article.publish', entry);
  await c.db.tx(async (q) => {
    const kept = list.map((r) => r.id);
    if (await q.one('select 1 from signal_items where region is not null and region <> all($1) limit 1', [kept])) throw conflict('Zu einer entfernten Region gibt es noch Einträge.');
    await q.run('delete from signal_regions where id <> all($1)', [kept]);
    for (const [i, r] of list.entries()) await q.run('insert into signal_regions (id, name, position) values ($1, $2, $3) on conflict (id) do update set name = excluded.name, position = excluded.position', [r.id, r.name, i]);
    await audit(q, me, entry);
  });
}

export const tidySignal = (c: Ctx) => c.db.run(`delete from signal_items where status = 'retracted' and updated_at < now() - interval '180 days' or status in ('published', 'corrected') and coalesce(expires_at, published_at) < now() - interval '180 days'`);
