import { COSMETICS, LEVEL_POINTS, MAX_DAYS_PER_MONTH, cleanLook, levelFor, levelPoints, type Award, type AwardRule, type Look, type Progress } from '../../src/domain/identity';
import { MAX_POINTS_MUTUAL, MAX_POINTS_PER_PERSON, MAX_TENURE_MONTHS, MIN_DAYS_TO_THANK, RANK_META, RANK_PEOPLE, SIGNAL_WEIGHT, TITLE_META, nextRank, settleRank } from '../../src/domain/reputation';
import { RANK_ORDER, type Id, type Rank } from '../../src/domain/types';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { invalid, notFound } from './errors';
import { note, ring } from './notices';
import type { Me } from './session';
import { berlinDay } from './stats';

/**
 * Recognition. Counts thanks from different people, contributions checked by the team, ideas and
 * hosted events. How many messages somebody writes is never counted, nor time online or streaks,
 * and no permission ever looks at any of it.
 */

interface Basis extends Progress {
  thanks: number;
  sanctions: number;
}

const BASIS = `select p.user_id, p.rank, p.level, p.titles, u.created_at,
    coalesce(t.points, 0)::int as thanks, coalesce(t.people, 0)::int as people,
    coalesce(e.reviewed, 0)::int as reviewed, coalesce(e.hosted, 0)::int as hosted, coalesce(e.attended, 0)::int as attended, coalesce(e.ideas, 0)::int as ideas, coalesce(e.bugs, 0)::int as bugs,
    coalesce(d.days, 0)::int as days,
    (select count(*) from sanctions s where s.user_id = p.user_id and s.revoked_at is null and s.kind <> 'removal' and s.created_at > now() - interval '1 year')::int as sanctions,
    floor(extract(epoch from now() - u.created_at) / 2629800)::int as months
  from profiles p join users u on u.id = p.user_id and u.status = 'active'
  left join user_progress d on d.user_id = p.user_id
  left join (select user_id, sum(least(n * $1::int, case when mutual then $3::int else $2::int end)) as points, count(*) as people from (
      select a.user_id, a.source, count(*) as n, exists (select 1 from reputation_events b where b.user_id = a.source::uuid and b.kind = 'helpful-thanks' and b.source = a.user_id::text) as mutual
        from reputation_events a where a.kind = 'helpful-thanks' group by a.user_id, a.source) x group by user_id) t on t.user_id = p.user_id
  left join (select user_id, count(*) filter (where kind = 'reviewed-contribution') as reviewed, count(*) filter (where kind = 'event-hosted') as hosted, count(*) filter (where kind = 'event-attended') as attended,
      count(*) filter (where kind = 'idea-accepted') as ideas, count(*) filter (where kind = 'idea-accepted' and reason = 'bug') as bugs from reputation_events where kind <> 'helpful-thanks' group by user_id) e on e.user_id = p.user_id`;
const ARGS = [SIGNAL_WEIGHT['helpful-thanks'], MAX_POINTS_PER_PERSON, MAX_POINTS_MUTUAL];

export const scoreOf = (b: Pick<Basis, 'thanks' | 'reviewed' | 'hosted' | 'ideas' | 'sanctions' | 'months'>) =>
  Math.max(0, b.thanks + b.reviewed * SIGNAL_WEIGHT['reviewed-contribution'] + b.hosted * SIGNAL_WEIGHT['event-hosted'] + b.ideas * SIGNAL_WEIGHT['idea-accepted'] + b.sanctions * SIGNAL_WEIGHT['moderation-upheld'] + Math.min(b.months, MAX_TENURE_MONTHS) * SIGNAL_WEIGHT['tenure-month']);

/** Days of taking part. Looked up once an hour for today and yesterday, never while somebody is writing. */
async function countDays(c: Ctx) {
  for (const back of [1, 0]) {
    const day = berlinDay(Date.now() - back * 86_400_000);
    await c.db.run(
      `insert into user_progress (user_id, days, month_days, last_day)
       select distinct m.author_id, 1, 1, $1::date from messages m join rooms r on r.id = m.channel_id and r.area_id is null
        where m.kind = 'user' and m.author_id is not null and m.deleted is null and m.created_at >= $1::date::timestamp at time zone 'Europe/Berlin' and m.created_at < ($1::date + 1)::timestamp at time zone 'Europe/Berlin'
       on conflict (user_id) do update set
         days = user_progress.days + case when date_trunc('month', user_progress.last_day) = date_trunc('month', $1::date) and user_progress.month_days >= $2 then 0 else 1 end,
         month_days = case when date_trunc('month', user_progress.last_day) = date_trunc('month', $1::date) then least(user_progress.month_days + 1, $2) else 1 end,
         last_day = $1::date
       where user_progress.last_day is null or user_progress.last_day < $1::date`,
      [day, MAX_DAYS_PER_MONTH],
    );
  }
}

/** Collects what is new and adjusts levels, ranks and awards. Runs hourly; running it twice changes nothing. */
export async function updateReputation(c: Ctx): Promise<number> {
  await countDays(c);
  // Titles somebody received while 0.9 ran again after a rollback.
  await c.db.run('insert into user_awards (user_id, award_id) select p.user_id, a.id from profiles p join awards a on a.id = any(p.titles) on conflict do nothing');
  // Thanks count once per person and day, only from accounts older than a week that take part themselves, and only while they stand.
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day)
     select distinct m.author_id, 'helpful-thanks', r.user_id::text, m.created_at::date from messages m join reactions r on r.message_id = m.id join users u on u.id = r.user_id left join rooms rm on rm.id = m.channel_id
        join user_progress d on d.user_id = r.user_id and d.days >= $1
      where rm.area_id is null and m.created_at > now() - interval '3 days' and m.channel_id not like 'dm:%' and m.author_id is not null and r.user_id <> m.author_id
        and r.kind in ('helpful', 'respect') and u.status = 'active' and u.created_at < now() - interval '7 days'
     on conflict do nothing`,
    [MIN_DAYS_TO_THANK],
  );
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day)
     select host_id, 'event-hosted', id::text, ends_at::date from community_events where status = 'approved' and audience <> 'commercial' and host_id is not null and ends_at < now() and ends_at > now() - interval '7 days'
     on conflict do nothing`,
  );
  // Said yes, and it took place. At most four a month, so that a list of events is no ladder.
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day)
     select user_id, 'event-attended', id, day from (
       select g.user_id, e.id::text as id, e.ends_at::date as day, row_number() over (partition by g.user_id order by e.ends_at) + (select count(*) from reputation_events x where x.user_id = g.user_id and x.kind = 'event-attended' and x.day >= date_trunc('month', now())::date) as n
         from event_guests g join community_events e on e.id = g.event_id where g.state = 'going' and e.status = 'approved' and e.host_id is distinct from g.user_id and e.ends_at < now() and e.ends_at > now() - interval '7 days'
           and not exists (select 1 from reputation_events y where y.user_id = g.user_id and y.kind = 'event-attended' and y.source = e.id::text)) z
      where n <= 4 on conflict do nothing`,
  );
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day, reason)
     select user_id, 'idea-accepted', id::text, created_at::date, kind from wishes where user_id is not null and ((kind = 'bug' and status = 'done') or (kind <> 'bug' and status in ('planned', 'progress', 'done')))
     on conflict do nothing`,
  );

  const awards = await c.db.rows('select * from awards where active and rule is not null');
  const held = new Set((await c.db.rows('select user_id, award_id from user_awards')).map((r) => `${r.user_id}|${r.award_id}`));
  const first = awards.find((a) => a.rule === 'first');
  const early = new Set(first ? (await c.db.rows('select id from users order by created_at, id limit $1', [first.threshold])).map((r) => r.id as Id) : []);
  let changed = 0;
  for (const r of await c.db.rows(BASIS, ARGS)) {
    const b = r as unknown as Basis & { bugs: number };
    const rank = r.rank as Rank;
    const next = settleRank(rank, scoreOf(b), b.people);
    // A level is what somebody has done. It never falls.
    const level = Math.max(r.level as number, levelFor(levelPoints(b)));
    const value: Record<AwardRule, number> = { months: b.months, thankers: b.people, ideas: b.ideas - b.bugs, bugs: b.bugs, hosted: b.hosted, attended: b.attended, first: 0 };
    const won = awards.filter((a) => !held.has(`${r.user_id}|${a.id}`) && (a.rule === 'first' ? early.has(r.user_id) : value[a.rule as AwardRule] >= a.threshold));
    if (next === rank && level === r.level && !won.length) continue;
    await c.db.tx(async (q) => {
      await q.run('update profiles set rank = $2, level = $3 where user_id = $1', [r.user_id, next, level]);
      for (const a of won) await give(q, r.user_id, a);
      const news = [
        ...(RANK_ORDER.indexOf(next) > RANK_ORDER.indexOf(rank) ? [`Neuer Rang: ${RANK_META[next].label}. ${RANK_META[next].description}`] : []),
        ...(level > r.level && level % 5 === 0 ? [`Du hast Level ${level} erreicht.`] : []),
        ...won.map((a) => `Neue Auszeichnung: ${a.name}.`),
      ];
      // One note for everything at once: recognition should not ring all day.
      if (news.length) await note(q, r.user_id, { kind: 'rank', text: news.join(' '), url: '/fortschritt', optional: 'notifyProgress' });
    });
    changed++;
    profileChanged(c, r.user_id);
  }
  return changed;
}

/** Titles that already existed in 0.9 are kept in both places, so that going back loses nothing. */
async function give(q: Q, userId: Id, a: Row, by: Id | null = null, reason = ''): Promise<boolean> {
  const n = await q.run('insert into user_awards (user_id, award_id, granted_by, reason) values ($1, $2, $3, $4) on conflict do nothing', [userId, a.id, by, reason]);
  if (n && Object.hasOwn(TITLE_META, a.id)) await q.run('update profiles set titles = array_append(titles, $2) where user_id = $1 and not ($2 = any(titles))', [userId, a.id]);
  return !!n;
}

function profileChanged(c: Ctx, id: Id) {
  c.people.invalidate(id);
  c.hub.presenceChanged(id);
  c.hub.toUser(id, { t: 'me' });
  ring(c, id);
}

const toAward = (r: Row): Award => ({ id: r.id, kind: r.kind, name: r.name, description: r.description, criteria: r.criteria, glyph: r.glyph, rule: r.rule ?? undefined, threshold: r.threshold ?? undefined, active: r.active });

/** Cosmetics the team has switched off. */
export const cosmeticsOff = async (q: Q): Promise<string[]> => ((await q.one(`select value from settings where key = 'identity'`))?.value?.off as string[] | undefined) ?? [];

/** The person's own basis, in full. Nobody else sees it, and there are no rankings. */
export async function basisOf(c: Ctx, id: Id) {
  const b = (await c.db.one(`${BASIS} where p.user_id = $4`, [...ARGS, id])) as (Basis & { bugs: number } & Row) | undefined;
  if (!b) throw notFound();
  const [awards, mine, off, look] = await Promise.all([
    c.db.rows('select * from awards order by position, name'),
    c.db.rows('select award_id, granted_at, reason from user_awards where user_id = $1', [id]),
    cosmeticsOff(c.db),
    c.db.one('select look, title from profiles where user_id = $1', [id]),
  ]);
  const score = scoreOf(b);
  const points = levelPoints(b);
  const progress = Object.fromEntries(LEVEL_POINTS.map((x) => [x.key, b[x.key]])) as unknown as Progress;
  const value: Record<AwardRule, number> = { months: b.months, thankers: b.people, ideas: b.ideas - b.bugs, bugs: b.bugs, hosted: b.hosted, attended: b.attended, first: 0 };
  const next = b.rank === 'legacy' ? null : nextRank(b.rank as Rank);
  return {
    rank: b.rank as Rank,
    score,
    next: next && { ...next, people: RANK_PEOPLE[next.rank] },
    people: b.people,
    reviewed: b.reviewed,
    hosted: b.hosted,
    sanctions: b.sanctions,
    months: Math.min(b.months, MAX_TENURE_MONTHS),
    level: b.level as number,
    points,
    progress,
    look: { ...(look!.look as Look), title: (look!.look as Look).title ?? look!.title ?? undefined },
    off,
    awards: awards
      .map((r) => ({ ...toAward(r), at: mine.find((m) => m.award_id === r.id)?.granted_at as number | undefined, reason: (mine.find((m) => m.award_id === r.id)?.reason || undefined) as string | undefined, have: r.rule && r.rule !== 'first' ? Math.min(value[r.rule as AwardRule], r.threshold) : undefined }))
      // What cannot be reached any more is only shown to those who have it.
      .filter((a) => a.at || (a.active && !NOT_REACHABLE.includes(a.id))),
  };
}
const NOT_REACHABLE = ['founder', 'early-member', 'original-member', 'founding-member', 'founding-seal'];

/** What others see. Only known, unlocked and own things are kept, whatever the request says. */
export async function setLook(c: Ctx, me: Me, raw: unknown) {
  const p = (await c.db.one('select level, rank from profiles where user_id = $1', [me.id]))!;
  const awards = (await c.db.rows('select a.id, a.kind from user_awards u join awards a on a.id = u.award_id and a.active where u.user_id = $1', [me.id])) as unknown as { id: string; kind: 'title' | 'badge' }[];
  const look = cleanLook(raw, { level: p.level, rank: p.rank, awards, off: await cosmeticsOff(c.db) });
  await c.db.run('update profiles set look = $2, title = $3 where user_id = $1', [me.id, JSON.stringify(look), look.title && Object.hasOwn(TITLE_META, look.title) ? look.title : null]);
  c.people.invalidate(me.id);
  c.hub.presenceChanged(me.id);
  c.hub.toUser(me.id, { t: 'me' });
  return { look };
}

/** Recognition by the team: a checked contribution, or an award. Never for oneself. */
export async function recognise(c: Ctx, me: Me, userId: Id, input: { title?: string; reason: string }) {
  const entry = { permission: 'user.manage' as const, action: input.title ? 'recognition.award' : 'recognition.contribution', objectType: 'account', objectId: userId, reason: input.reason, diff: input.title ? [{ field: 'award', after: input.title }] : undefined };
  await requirePermission(c.db, me, 'user.manage', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Anerkennung vergibt immer eine andere Person');
  const award = input.title ? await c.db.one('select * from awards where id = $1 and active', [input.title]) : undefined;
  if (input.title && (!award || ['founder', 'founding-member', 'founding-seal'].includes(award.id))) throw invalid('Diese Auszeichnung wird nicht vergeben.');
  const p = await c.people.get(userId);
  if (!p || p.deleted) throw notFound('Dieses Profil gibt es nicht.');
  await c.db.tx(async (q) => {
    if (award) {
      if (!(await give(q, userId, award, me.id, input.reason))) throw invalid('Diese Auszeichnung hat die Person schon.');
      await note(q, userId, { kind: 'rank', text: `Neue Auszeichnung: ${award.name}. ${input.reason}`, url: '/fortschritt' });
    } else {
      await contribution(q, userId, `team:${me.id}`, me.id, input.reason);
      await note(q, userId, { kind: 'rank', text: `Das Team dankt dir: ${input.reason}`, url: '/fortschritt' });
    }
    await audit(q, me, entry);
  });
  profileChanged(c, userId);
}

/** The highest rank is given by people, and an award given by mistake can be taken back. */
export async function correct(c: Ctx, me: Me, userId: Id, input: { award?: string; legend?: boolean; reason: string }) {
  const entry = { permission: 'user.manage' as const, action: input.award ? 'recognition.revoke' : input.legend ? 'recognition.legend' : 'recognition.legend-end', objectType: 'account', objectId: userId, reason: input.reason, diff: input.award ? [{ field: 'award', before: input.award }] : undefined };
  await requirePermission(c.db, me, 'user.manage', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Anerkennung vergibt immer eine andere Person');
  await c.db.tx(async (q) => {
    let n = 0;
    if (input.award) {
      n = await q.run('delete from user_awards where user_id = $1 and award_id = $2', [userId, input.award]);
      await q.run('update profiles set titles = array_remove(titles, $2), title = nullif(title, $2) where user_id = $1', [userId, input.award]);
    } else if (input.legend !== undefined) n = await q.run(`update profiles set rank = $2 where user_id = $1 and (rank = 'legacy') <> $3`, [userId, input.legend ? 'legacy' : 'member', input.legend]);
    if (!n) throw invalid('Daran ändert sich nichts.');
    if (input.legend) await note(q, userId, { kind: 'rank', text: `Neuer Rang: ${RANK_META.legacy.label}. ${input.reason}`, url: '/fortschritt' });
    await audit(q, me, entry);
  });
  profileChanged(c, userId);
}

/* ---------------------------------------------------------------- council */

const need = (c: Ctx, me: Me, action: string, id = '*', reason?: string) => requirePermission(c.db, me, 'identity.manage', { action, objectType: 'award', objectId: id, reason });

export async function manageAwards(c: Ctx, me: Me) {
  await need(c, me, 'identity.read');
  const k = c.cfg.INSIGHTS_MIN_GROUP;
  const [awards, ranks, levels, off, looks] = await Promise.all([
    c.db.rows('select a.*, (select count(*) from user_awards u where u.award_id = a.id) as holders from awards a order by position, name'),
    c.db.rows(`select rank, count(*) as n from profiles p join users u on u.id = p.user_id and u.status = 'active' group by rank`),
    c.db.rows(`select ((level - 1) / 5) as band, count(*) as n from profiles p join users u on u.id = p.user_id and u.status = 'active' group by 1 order by 1`),
    cosmeticsOff(c.db),
    c.db.rows(`select s.v as id, count(*) as n from profiles p, lateral (values (p.look->>'frame'), (p.look->>'tint'), (p.look->>'sheet')) as s (v) where s.v is not null group by 1`),
  ]);
  const small = (n: number) => (n === 0 || n >= k ? n : null);
  return {
    awards: awards.map((r) => ({ ...toAward(r), holders: r.holders as number })),
    ranks: ranks.map((r) => ({ rank: r.rank as Rank, n: small(r.n) })),
    levels: levels.map((r) => ({ from: (r.band as number) * 5 + 1, n: small(r.n) })),
    cosmetics: looks.map((r) => ({ id: r.id as string, n: small(r.n) })),
    off,
  };
}

export interface AwardInput {
  kind: 'title' | 'badge';
  name: string;
  description: string;
  criteria: string;
  glyph: string;
  rule: AwardRule | null;
  threshold: number | null;
  active: boolean;
}
export async function saveAward(c: Ctx, me: Me, id: string | undefined, a: AwardInput, reason: string) {
  const key = id ?? nickSlug(a.name);
  await need(c, me, id ? 'award.update' : 'award.create', key, reason);
  if ((a.rule === null) !== (a.threshold === null)) throw invalid('Eine automatische Vergabe braucht eine Regel und eine Zahl.');
  await c.db.tx(async (q) => {
    const old = await q.one('select * from awards where id = $1 for update', [key]);
    if (!id && old) throw invalid('Eine Auszeichnung mit diesem Namen gibt es schon.');
    if (id && !old) throw notFound('Diese Auszeichnung gibt es nicht.');
    // Its kind stays: somebody may carry it already.
    await q.run(
      `insert into awards (id, kind, name, description, criteria, glyph, rule, threshold, active, updated_by) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (id) do update set name = $3, description = $4, criteria = $5, glyph = $6, rule = $7, threshold = $8, active = $9, updated_by = $10, updated_at = now()`,
      [key, old?.kind ?? a.kind, a.name, a.description, a.criteria, a.glyph, a.rule, a.threshold, a.active, me.id],
    );
    await audit(q, me, { permission: 'identity.manage', action: id ? 'award.update' : 'award.create', objectType: 'award', objectId: key, reason, diff: old ? (['name', 'rule', 'threshold', 'active'] as const).filter((f) => String(old[f]) !== String(a[f])).map((f) => ({ field: f, before: String(old[f]), after: String(a[f]) })) : undefined });
  });
  await loadAwards(c);
  return { id: key };
}
const nickSlug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36).padEnd(2, 'x');

export async function setCosmeticsOff(c: Ctx, me: Me, off: string[], reason: string) {
  await need(c, me, 'cosmetics.update', '*', reason);
  const known = off.filter((x) => COSMETICS.some((k) => k.id === x));
  await c.db.tx(async (q) => {
    await q.run(`insert into settings (key, value, updated_by) values ('identity', $1, $2) on conflict (key) do update set value = $1, updated_by = $2, updated_at = now()`, [JSON.stringify({ off: known }), me.id]);
    await audit(q, me, { permission: 'identity.manage', action: 'cosmetics.update', objectType: 'settings', objectId: 'identity', reason, diff: [{ field: 'off', after: known.join(', ') || 'keine' }] });
  });
  await loadAwards(c);
}

/** Names of awards and what is switched off, kept at hand because every profile needs them. */
export async function loadAwards(c: Pick<Ctx, 'db' | 'people'>) {
  c.people.setAwards((await c.db.rows('select id, kind, name, glyph from awards where active')) as unknown as { id: string; kind: string; name: string; glyph: string }[], await cosmeticsOff(c.db));
}

export const contribution = (q: Q, userId: Id, source: string, by: Id, reason: string) =>
  q.run(`insert into reputation_events (user_id, kind, source, granted_by, reason) values ($1, 'reviewed-contribution', $2, $3, $4) on conflict do nothing`, [userId, source, by, reason]);
