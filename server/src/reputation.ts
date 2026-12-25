import { MAX_POINTS_PER_PERSON, MAX_TENURE_MONTHS, RANK_META, SIGNAL_WEIGHT, TITLE_META, nextRank, rankForScore } from '../../src/domain/reputation';
import { RANK_ORDER, type Id, type Rank, type TitleId } from '../../src/domain/types';
import { audit, refuse, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { invalid, notFound } from './errors';
import { note, ring } from './notices';
import type { Me } from './session';

/**
 * Recognition. Counts thanks from different people, contributions checked by the team and hosted
 * events. It never counts messages, time online or streaks, and no permission ever looks at it.
 */

interface Basis {
  thanks: number;
  people: number;
  reviewed: number;
  hosted: number;
  sanctions: number;
  months: number;
}

const BASIS = `select p.user_id, p.rank, p.titles, u.created_at,
    coalesce(t.points, 0)::int as thanks, coalesce(t.people, 0)::int as people, coalesce(e.reviewed, 0)::int as reviewed, coalesce(e.hosted, 0)::int as hosted,
    (select count(*) from sanctions s where s.user_id = p.user_id and s.revoked_at is null and s.kind <> 'removal' and s.created_at > now() - interval '1 year')::int as sanctions,
    floor(extract(epoch from now() - u.created_at) / 2629800)::int as months
  from profiles p join users u on u.id = p.user_id and u.status = 'active'
  left join (select user_id, sum(least(n * $1::int, $2::int)) as points, count(*) as people from (select user_id, source, count(*) as n from reputation_events where kind = 'helpful-thanks' group by user_id, source) x group by user_id) t on t.user_id = p.user_id
  left join (select user_id, count(*) filter (where kind = 'reviewed-contribution') as reviewed, count(*) filter (where kind = 'event-hosted') as hosted from reputation_events group by user_id) e on e.user_id = p.user_id`;
const ARGS = [SIGNAL_WEIGHT['helpful-thanks'], MAX_POINTS_PER_PERSON];

export const scoreOf = (b: Basis) =>
  Math.max(0, b.thanks + b.reviewed * SIGNAL_WEIGHT['reviewed-contribution'] + b.hosted * SIGNAL_WEIGHT['event-hosted'] + b.sanctions * SIGNAL_WEIGHT['moderation-upheld'] + Math.min(b.months, MAX_TENURE_MONTHS) * SIGNAL_WEIGHT['tenure-month']);

/** Collects what is new and adjusts ranks. Runs hourly; running it twice changes nothing. */
export async function updateReputation(c: Ctx): Promise<number> {
  // Thanks count once per person and day, only from accounts older than a week, and only while they stand.
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day)
     select distinct m.author_id, 'helpful-thanks', r.user_id::text, m.created_at::date from messages m join reactions r on r.message_id = m.id join users u on u.id = r.user_id left join rooms rm on rm.id = m.channel_id
      where rm.area_id is null and m.created_at > now() - interval '3 days' and m.channel_id not like 'dm:%' and m.author_id is not null and r.user_id <> m.author_id
        and r.kind in ('helpful', 'respect') and u.status = 'active' and u.created_at < now() - interval '7 days'
     on conflict do nothing`,
  );
  await c.db.run(
    `insert into reputation_events (user_id, kind, source, day)
     select host_id, 'event-hosted', id::text, ends_at::date from community_events where status = 'approved' and host_id is not null and ends_at < now() and ends_at > now() - interval '7 days'
     on conflict do nothing`,
  );
  let changed = 0;
  for (const r of await c.db.rows(BASIS, ARGS)) {
    const rank = r.rank as Rank;
    // The highest rank is a decision by people and stays until people change it.
    const next = rank === 'legacy' ? rank : rankForScore(scoreOf(r as unknown as Basis));
    const titles = [...(r.titles as TitleId[])];
    if ((r.months as number) >= 12 && !titles.includes('veteran')) titles.push('veteran');
    if ((r.people as number) >= 25 && !titles.includes('top-helper')) titles.push('top-helper');
    if (next === rank && titles.length === r.titles.length) continue;
    await c.db.tx(async (q) => {
      await q.run('update profiles set rank = $2, titles = $3 where user_id = $1', [r.user_id, next, titles]);
      if (RANK_ORDER.indexOf(next) > RANK_ORDER.indexOf(rank)) await note(q, r.user_id, { kind: 'rank', text: `Du bist jetzt ${RANK_META[next].label}. ${RANK_META[next].description}`, url: '/profile' });
    });
    changed++;
    profileChanged(c, r.user_id);
  }
  return changed;
}

function profileChanged(c: Ctx, id: Id) {
  c.people.invalidate(id);
  c.hub.presenceChanged(id);
  c.hub.toUser(id, { t: 'me' });
  ring(c, id);
}

/** The person's own basis, in full. Nobody else sees it, and there are no rankings. */
export async function basisOf(c: Ctx, id: Id) {
  const b = await c.db.one(`${BASIS} where p.user_id = $3`, [...ARGS, id]);
  if (!b) throw notFound();
  const score = scoreOf(b as unknown as Basis);
  return { rank: b.rank as Rank, score, next: b.rank === 'legacy' ? null : nextRank(b.rank as Rank), people: b.people as number, reviewed: b.reviewed as number, hosted: b.hosted as number, sanctions: b.sanctions as number, months: Math.min(b.months as number, MAX_TENURE_MONTHS) };
}

/** Recognition by the team: a checked contribution, or a title. Never for oneself. */
export async function recognise(c: Ctx, me: Me, userId: Id, input: { title?: TitleId; reason: string }) {
  const entry = { permission: 'user.manage' as const, action: input.title ? 'recognition.title' : 'recognition.contribution', objectType: 'account', objectId: userId, reason: input.reason, diff: input.title ? [{ field: 'title', after: input.title }] : undefined };
  await requirePermission(c.db, me, 'user.manage', entry);
  if (userId === me.id) await refuse(c.db, me, entry, 'Anerkennung vergibt immer eine andere Person');
  if (input.title && TITLE_META[input.title].restricted) throw invalid('Dieser Titel wird nicht vergeben.');
  const p = await c.people.get(userId);
  if (!p || p.deleted) throw notFound('Dieses Profil gibt es nicht.');
  await c.db.tx(async (q) => {
    if (input.title) {
      const n = await q.run('update profiles set titles = array_append(titles, $2) where user_id = $1 and not ($2 = any(titles))', [userId, input.title]);
      if (!n) throw invalid('Diesen Titel hat die Person schon.');
      await note(q, userId, { kind: 'rank', text: `Neuer Titel: ${TITLE_META[input.title].label}. ${input.reason}`, url: '/profile' });
    } else {
      await contribution(q, userId, `team:${me.id}`, me.id, input.reason);
      await note(q, userId, { kind: 'rank', text: `Das Team dankt dir: ${input.reason}`, url: '/profile' });
    }
    await audit(q, me, entry);
  });
  profileChanged(c, userId);
}

export const contribution = (q: Q, userId: Id, source: string, by: Id, reason: string) =>
  q.run(`insert into reputation_events (user_id, kind, source, granted_by, reason) values ($1, 'reviewed-contribution', $2, $3, $4) on conflict do nothing`, [userId, source, by, reason]);
