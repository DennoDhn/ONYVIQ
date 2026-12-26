import { COSMETICS } from '../../src/domain/identity';
import { DEFAULT_LAYOUT, TILE_IDS, cleanLayout } from '../../src/domain/dashboard';
import { REGIONS } from '../../src/domain/regions';
import type { Ctx } from './ctx';
import { few, groups } from './insights';

/**
 * Figures of the parts that came with 0.10. Sums from fixed lists only: no question somebody asked
 * ModBOT, no title of a listing, nothing about a single person. Groups under the minimum stay hidden.
 */
export async function companionFigures(c: Ctx, from: string, to: string, sums: { metric: string; dim: string; n: number }[]) {
  const k = c.cfg.INSIGHTS_MIN_GROUP;
  const of = (metric: string) => sums.filter((r) => r.metric === metric).map((r) => ({ name: r.dim, n: r.n })).sort((a, b) => b.n - a.n);
  const span = (col = 'created_at') => `${col} >= $1::date and ${col} < $2::date + 1`;
  const region = (rows: { name: string; n: number }[]) => groups(rows.map((r) => ({ name: REGIONS[r.name]?.name ?? 'Ohne Angabe', n: r.n })), k);
  const pairs = async (sql: string, args: unknown[] = [from, to]) => (await c.db.rows(sql, args)).map((r) => ({ name: (r.name ?? '') as string, n: r.n as number }));

  const [signals, ranks, levels, awards, looks, thanks, boards, tk, tr, ts, te, ek, er, ea, ev, lk, lc, lr, ls, objects] = await Promise.all([
    c.db.rows(`select rule, step, status, count(*) as n from mod_signals where ${span()} group by rule, step, status`, [from, to]),
    pairs(`select p.rank as name, count(*) as n from profiles p join users u on u.id = p.user_id and u.status = 'active' group by 1`, []),
    c.db.rows(`select (level - 1) / 5 as band, count(*) as n from profiles p join users u on u.id = p.user_id and u.status = 'active' group by 1 order by 1`),
    pairs('select a.name, count(*) as n from user_awards u join awards a on a.id = u.award_id group by 1', []),
    pairs(`select s.v as name, count(*) as n from profiles p, lateral (values (p.look->>'frame'), (p.look->>'tint'), (p.look->>'sheet')) as s (v) where s.v is not null group by 1`, []),
    c.db.one(
      `select count(*) as all, count(*) filter (where exists (select 1 from reputation_events b where b.kind = 'helpful-thanks' and b.user_id::text = a.source and b.source = a.user_id::text)) as mutual,
         (select count(*) from (select 1 from reputation_events where kind = 'helpful-thanks' and ${span('day')} group by user_id, source having count(*) >= 10) x) as eager
       from reputation_events a where a.kind = 'helpful-thanks' and ${span('a.day')}`, [from, to]),
    c.db.rows('select layout from user_dashboards limit 5000'),
    pairs(`select kind as name, count(*) as n from traffic_reports where ${span()} group by 1`),
    pairs(`select region as name, count(*) as n from traffic_reports where ${span()} group by 1`),
    pairs(`select source as name, count(*) as n from traffic_reports where ${span()} group by 1`),
    pairs(`select status as name, count(*) as n from traffic_reports where ${span()} group by 1`),
    pairs(`select category as name, count(*) as n from community_events where status = 'approved' and ${span('starts_at')} group by 1`),
    pairs(`select region as name, count(*) as n from community_events where status = 'approved' and region is not null and ${span('starts_at')} group by 1`),
    pairs(`select audience as name, count(*) as n from community_events where status = 'approved' and ${span('starts_at')} group by 1`),
    pairs(`select status as name, count(*) as n from community_events where ${span('starts_at')} group by 1`),
    pairs(`select kind as name, count(*) as n from listings where ${span()} group by 1`),
    pairs(`select category as name, count(*) as n from listings where ${span()} group by 1`),
    pairs(`select region as name, count(*) as n from listings where ${span()} and region is not null group by 1`),
    c.db.rows(`select status as name, count(*) as n, count(*) filter (where status = 'review' and updated_at < now() - interval '2 days') as waiting from listings group by 1`),
    pairs(`select object_type as name, count(*) as n from cases where object_type is not null and ${span()} group by 1`),
  ]);
  const reported = (t: string) => few(objects.find((o) => o.name === t)?.n ?? 0, k);
  const layouts = boards.map((r) => cleanLayout(r.layout));
  const count = (list: string[]) => {
    const m = new Map<string, number>();
    for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m].map(([name, n]) => ({ name, n }));
  };
  const small = (rows: { name: string; n: number }[]) => rows.sort((a, b) => b.n - a.n).map((r) => ({ name: r.name, n: few(r.n, k) }));
  return {
    modbot: {
      opened: of('modbot.open'),
      commands: of('modbot.command'),
      help: of('modbot.help'),
      /** Questions without an answer: how many, never which. */
      unanswered: of('modbot.missed').reduce((s, r) => s + r.n, 0),
      answered: of('modbot.help').reduce((s, r) => s + r.n, 0),
      reached: of('modbot.went'),
      abandoned: of('modbot.left'),
      quiet: of('modbot.quiet').reduce((s, r) => s + r.n, 0),
      hints: small(count(signals.flatMap((s) => Array<string>(s.n as number).fill(s.rule as string)))),
      handedOver: signals.filter((s) => s.step === 4).reduce((s, r) => s + (r.n as number), 0),
      dismissed: signals.filter((s) => s.status === 'dismissed').reduce((s, r) => s + (r.n as number), 0),
      cases: signals.filter((s) => s.status === 'case').reduce((s, r) => s + (r.n as number), 0),
    },
    identity: {
      ranks: small(ranks),
      levels: levels.map((r) => ({ from: (r.band as number) * 5 + 1, n: few(r.n as number, k) })),
      awards: groups(awards, k),
      cosmetics: groups(looks.map((r) => ({ name: COSMETICS.find((x) => x.id === r.name)?.name ?? r.name, n: r.n })), k),
      thanks: { all: few(thanks!.all, k), mutual: few(thanks!.mutual, k), eagerPairs: thanks!.eager as number },
    },
    dashboard: {
      custom: few(boards.length, k),
      shown: groups(count(layouts.flatMap((l) => l.tiles)), k),
      hidden: groups(count(layouts.flatMap((l) => DEFAULT_LAYOUT.tiles.filter((t) => !l.tiles.includes(t)))), k),
      unused: TILE_IDS.filter((t) => boards.length >= k && !layouts.some((l) => l.tiles.includes(t))),
      links: groups(count(layouts.flatMap((l) => l.links.map((x) => (x.startsWith('/rooms/') ? 'Raum' : x)))), k),
    },
    traffic: { kinds: tk, regions: region(tr), sources: ts, status: te, votes: of('traffic.vote'), reported: reported('traffic') },
    events: { categories: ek, regions: region(er), audience: ea, status: ev, answers: of('event.answer').map((x) => ({ name: x.name, n: few(x.n, k) })), reported: reported('event') },
    market: { kinds: lk, categories: lc, regions: region(lr), status: ls.map((r) => ({ name: r.name as string, n: r.n as number })), waiting: ls.reduce((s, r) => s + (r.waiting as number), 0), reported: reported('listing') },
  };
}
