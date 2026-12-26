import type { Id } from '../../src/domain/types';
import { COUNTRIES, REGIONS } from '../../src/domain/regions';
import { similarity } from '../../src/domain/support';
import { audit, requirePermission } from './audit';
import { companionFigures } from './companionFigures';
import { figures } from './launch';
import type { Ctx } from './ctx';
import { limits, limitsShape, problems, readHost, readReport, trend, type Limits } from './host';
import { mailFigures } from './outbox';
import type { Me } from './session';
import { berlinDay, HTTP_STEPS, quantile } from './stats';

/** Figures for the Council and the export. Everything about people is a sum; small groups are not shown. */

/** null: there are some, but too few to name the number. */
export const few = (n: number, k: number): number | null => (n === 0 || n >= k ? n : null);

/** Groups under `k` people disappear into one rest, and the rest is only counted if it is large enough itself. */
export function groups(rows: { name: string; n: number }[], k: number): { items: { name: string; n: number }[]; rest: number | null } {
  const items = rows.filter((r) => r.n >= k).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const rest = rows.filter((r) => r.n < k).reduce((s, r) => s + r.n, 0);
  return { items, rest: few(rest, k) };
}

const LONG = [1, 7, 30] as const;

export async function collect(c: Ctx, range: { from: string; to: string }) {
  const k = c.cfg.INSIGHTS_MIN_GROUP;
  const { from, to } = range;
  await c.stats.flush(c).catch(() => {});
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const before = berlinDay(Date.parse(from) - days * 86_400_000);
  const [rows, sums, prior, steps, cohorts, joined, rooms, topics, follows, interests, regionRows, wishes, faults, restarts] = await Promise.all([
    c.db.rows(`select to_char(day, 'YYYY-MM-DD') as day, metric, dim, value from metrics_daily where day between $1 and $2 and metric in ('visit', 'active.day', 'active.new', 'active.week', 'active.month', 'register.done', 'messages.open', 'members') order by day`, [from, to]),
    c.db.rows(`select metric, dim, sum(value)::float8 as n from metrics_daily where day between $1 and $2 and metric not like 'active.%' group by metric, dim`, [from, to]),
    c.db.rows(`select dim, sum(value)::float8 as n from metrics_daily where day >= $1 and day < $2 and metric = 'room.messages' group by dim`, [before, from]),
    c.db.one(`select count(*) as started, count(*) filter (where step >= 1) as s1, count(*) filter (where step >= 2) as s2, count(*) filter (where step >= 3) as s3, count(*) filter (where step >= 4) as s4, count(*) filter (where finished_at is not null) as finished, count(*) filter (where skipped_at is not null and finished_at is null) as skipped from onboarding where started_at >= $1::date and started_at < $2::date + 1`, [from, to]),
    c.db.one(
      `select ${LONG.map((d) => `count(distinct who) filter (where age = ${d} and day - age <= current_date - ${d}) as d${d}`).join(', ')} from active_days where day - age >= current_date - 34`,
    ),
    c.db.one(`select ${LONG.map((d) => `count(*) filter (where (created_at at time zone 'Europe/Berlin')::date <= current_date - ${d}) as d${d}`).join(', ')} from users where status = 'active' and (created_at at time zone 'Europe/Berlin')::date >= current_date - 34`),
    c.db.rows(`select r.id, r.name, r.created_at, t.name as topic, (select count(*) from room_members m where m.room_id = r.id) as members, (select count(*) from room_members m where m.room_id = r.id and m.joined_at >= $1::date) as joined from rooms r left join topics t on t.id = r.topic_id where r.kind in ('open', 'moderated') and r.area_id is null and r.status = 'active'`, [from]),
    c.db.rows(`select t.id, t.name, (select count(*) from topic_follows f where f.topic_id = t.id) as follows, (select count(*) from rooms r where r.topic_id = t.id and r.status = 'active') as rooms from topics t where not t.sensitive`),
    c.db.one('select count(distinct user_id) as n from topic_follows'),
    c.db.rows(`select i as name, count(*) as n from profiles p join users u on u.id = p.user_id, unnest(p.interests) i where u.status = 'active' group by i`),
    c.db.rows(`select r.country, r.region, lower(btrim(r.city)) as city, min(r.city) as label, count(*) as n from user_regions r join users u on u.id = r.user_id where u.status = 'active' group by grouping sets ((r.country), (r.country, r.region), (r.country, lower(btrim(r.city))))`),
    c.db.rows(`select w.number, w.kind, w.title, w.status, w.priority, w.created_at, (select count(*) from wish_votes v where v.wish_id = w.id) as votes from wishes w where w.status not in ('new', 'merged') order by votes desc limit 200`),
    c.db.rows(`select source, message, place, version, sum(count)::int as count, max(day)::text as last_day from error_reports where day between $1 and $2 group by source, message, place, version order by count desc limit 100`, [from, to]),
    readReport(c),
  ]);
  const of = (metric: string) => sums.filter((r) => r.metric === metric).map((r) => ({ name: r.dim as string, n: r.n as number }));
  const total = (metric: string, dim?: string) => of(metric).filter((r) => dim === undefined || r.name === dim).reduce((s, r) => s + r.n, 0);
  const dayValue = (day: string, metric: string, dim = '') => rows.find((r) => r.day === day && r.metric === metric && r.dim === dim)?.value as number | undefined;
  const list = [...new Set(rows.map((r) => r.day as string))];
  const last = (metric: string) => rows.filter((r) => r.metric === metric).at(-1)?.value as number | undefined;

  const roomList = rooms.map((r) => {
    const n = of('room.messages').find((x) => x.name === r.id)?.n ?? 0;
    const was = (prior.find((x) => x.dim === r.id)?.n ?? 0) as number;
    // Sum of the people per day, divided by the days: a mean, not the number of different people.
    const writers = (of('room.writers').find((x) => x.name === r.id)?.n ?? 0) / days;
    return { id: r.id as Id, name: r.name as string, topic: (r.topic ?? undefined) as string | undefined, ageDays: Math.floor((Date.now() - (r.created_at as number)) / 86_400_000), messages: n, before: was, writersPerDay: Math.round(writers * 10) / 10, members: few(r.members, k), joined: few(r.joined, k) };
  });
  const similarRooms: { a: string; b: string }[] = [];
  for (let i = 0; i < roomList.length && similarRooms.length < 20; i++) for (let j = i + 1; j < roomList.length; j++) if (similarity(roomList[i]!.name, roomList[j]!.name) >= 0.8) similarRooms.push({ a: roomList[i]!.name, b: roomList[j]!.name });

  const countryRows = regionRows.filter((r) => r.region === null && r.city === null);
  const seenCountry = new Set<string>();
  const countries = countryRows.filter((r) => !seenCountry.has(r.country) && seenCountry.add(r.country)).map((r) => ({ name: COUNTRIES[r.country] ?? 'Anderes Land', n: Math.max(...countryRows.filter((x) => x.country === r.country).map((x) => x.n as number)) }));
  const states = regionRows.filter((r) => r.region !== null).map((r) => ({ name: REGIONS[r.region]?.name ?? r.region, n: r.n as number }));
  const cities = regionRows.filter((r) => r.city !== null).map((r) => ({ name: r.label as string, n: r.n as number }));

  const companion = await companionFigures(c, from, to, sums as unknown as { metric: string; dim: string; n: number }[]);
  const http = of('http.ms');
  const hist = [...HTTP_STEPS.map(String), 'more'].map((s) => http.find((x) => x.name === s)?.n ?? 0);
  return {
    range: { from, to, days },
    minGroup: k,
    visitors: {
      visits: total('visit'),
      guests: total('visit', 'guest'),
      members: total('visit', 'member'),
      day: few(last('active.day') ?? 0, k),
      week: few(last('active.week') ?? 0, k),
      month: few(last('active.month') ?? 0, k),
      course: list.map((d) => ({ day: d, visits: (dayValue(d, 'visit', 'guest') ?? 0) + (dayValue(d, 'visit', 'member') ?? 0), active: few(dayValue(d, 'active.day') ?? 0, k), fresh: few(dayValue(d, 'active.new') ?? 0, k), registered: few(dayValue(d, 'register.done') ?? 0, k), messages: dayValue(d, 'messages.open') ?? 0 })),
      hours: Array.from({ length: 24 }, (_, h) => total('visit.hour', String(h).padStart(2, '0'))),
    },
    registration: { opened: total('app.register-open'), done: total('register.done'), refused: total('register.refused'), returned: LONG.map((d) => ({ day: d, base: few(joined![`d${d}`] as number, k), n: (joined![`d${d}`] as number) >= k ? few(cohorts![`d${d}`] as number, k) : null })) },
    onboarding: Object.fromEntries(Object.entries(steps!).map(([name, n]) => [name, few(n as number, k)])) as Record<'started' | 's1' | 's2' | 's3' | 's4' | 'finished' | 'skipped', number | null>,
    devices: { device: of('visit.device'), os: groups(of('visit.os'), k), browser: groups(of('visit.browser'), k), screen: of('visit.screen'), mode: of('visit.mode'), version: groups(of('visit.version'), k) },
    app: { offers: total('app.install-offer'), installed: total('app.install-done'), help: total('app.install-help'), updateShown: total('app.update-shown'), updateDone: total('app.update-done'), workerFailed: total('app.sw-failed'), liveLost: total('app.live-lost'), liveFailed: total('app.live-failed'), overflow: of('app.overflow') },
    rooms: { list: roomList.sort((a, b) => b.messages - a.messages), similar: similarRooms },
    topics: {
      list: topics.map((t) => ({ id: t.id as string, name: t.name as string, follows: few(t.follows, k), rooms: t.rooms as number })),
      followers: few(follows!.n, k),
      interests: groups(interests.map((r) => ({ name: r.name as string, n: r.n as number })), k),
    },
    regions: { countries: groups(countries, k), states: groups(states, k), cities: groups(cities, Math.max(k, 10)) },
    wishes: wishes.map((w) => ({ number: w.number as number, kind: w.kind as string, title: w.title as string, status: w.status as string, priority: w.priority as number, votes: w.votes as number, createdAt: w.created_at as number })),
    technical: { requests: hist.reduce((a, b) => a + b, 0), p50: quantile(hist, 0.5), p95: quantile(hist, 0.95), status: of('http.status'), faults: faults.map((f) => ({ source: f.source as string, message: f.message as string, place: f.place as string, version: f.version as string, count: f.count as number, lastDay: f.last_day as string })), restarts: total('server.start'), system: restarts },
    ...companion,
    mail: { ...(await mailFigures(c)), received: of('mail.in'), lost: total('mail.lost') },
  };
}
export type Figures = Awaited<ReturnType<typeof collect>>;

export const rangeOf = (days: number) => ({ from: berlinDay(Date.now() - (days - 1) * 86_400_000), to: berlinDay() });

export async function insights(c: Ctx, me: Me, days: number) {
  await requirePermission(c.db, me, 'insights.read', { action: 'insights.read', objectType: 'insights', objectId: '*' });
  const [all, launch] = await Promise.all([collect(c, rangeOf(days)), figures(c)]);
  return { ...all, launch: { registered: launch.registered, confirmed: launch.confirmed, waiting: launch.waiting, founders: launch.founders } };
}

/* --------------------------------------------------------------- operation */

const HALF_HOUR = `to_timestamp(floor(extract(epoch from at) / 1800) * 1800)`;
export async function operation(c: Ctx) {
  const [now, report, limit, open, course, daily, connections] = await Promise.all([
    readHost(c.cfg.EXPORT_DIR || '/'),
    readReport(c),
    limits(c),
    problems(c),
    c.db.rows(`select ${HALF_HOUR} as at, avg(cpu_pct)::float8 as cpu, min(mem_free_mb) as mem_free, max(mem_total_mb) as mem_total, max(swap_used_mb) as swap, max(rss_mb) as rss, max(p95_ms) as p95, sum(requests)::int as requests, max(connections) as connections, max(db_connections) as db_connections, max(queue) as queue, max(db_mb) as db_mb, max(disk_total_mb) as disk_total, min(disk_free_mb) as disk_free from ops_samples where at > now() - interval '7 days' group by 1 order by 1`),
    c.db.rows(`select to_char(day, 'YYYY-MM-DD') as day, metric, value from metrics_daily where metric in ('ops.db_mb', 'ops.disk_used_mb') and day > current_date - 60 order by day`),
    c.db.one(`select count(*) as n, current_setting('max_connections')::int as max from pg_stat_activity where datname = current_database()`),
  ]);
  const line = (metric: string) => daily.filter((r) => r.metric === metric).map((r) => ({ x: Date.parse(r.day) / 86_400_000, y: r.value as number }));
  const forecast = (metric: string) => {
    const t = trend(line(metric));
    return { days: line(metric).length, perDay: t && t.fit >= 0.5 ? Math.round(t.perDay * 10) / 10 : null };
  };
  const [db, disk] = [forecast('ops.db_mb'), forecast('ops.disk_used_mb')];
  const spare = now.diskTotalMb && now.diskFreeMb !== undefined ? now.diskTotalMb * (limit.diskPct / 100) - (now.diskTotalMb - now.diskFreeMb) : undefined;
  return {
    now,
    report,
    limits: limit,
    problems: open,
    database: { connections: connections!.n as number, max: connections!.max as number, pool: c.cfg.DB_POOL },
    course: course.map((r) => ({ at: r.at as number, cpu: r.cpu === null ? null : Math.round(r.cpu), memFree: r.mem_free as number | null, memTotal: r.mem_total as number | null, swap: r.swap as number | null, rss: r.rss as number, p95: r.p95 as number | null, requests: r.requests as number | null, connections: r.connections as number, dbConnections: r.db_connections as number | null, queue: r.queue as number | null, dbMb: r.db_mb as number, diskTotal: r.disk_total as number | null, diskFree: r.disk_free as number | null })),
    forecast: { database: db, disk: { ...disk, daysToLimit: disk.perDay && disk.perDay > 0 && spare && spare > 0 ? Math.round(spare / disk.perDay) : null } },
  };
}
export type Operation = Awaited<ReturnType<typeof operation>>;

export async function setLimits(c: Ctx, me: Me, l: Limits) {
  const entry = { action: 'ops.limits', objectType: 'settings', objectId: 'limits' };
  await requirePermission(c.db, me, 'ops.manage', entry);
  const value = limitsShape.parse(l);
  const old = await limits(c);
  await c.db.tx(async (q) => {
    await q.run(`insert into settings (key, value, updated_by) values ('limits', $1, $2) on conflict (key) do update set value = $1, updated_by = $2, updated_at = now()`, [JSON.stringify(value), me.id]);
    await audit(q, me, { ...entry, permission: 'ops.manage', diff: (Object.keys(value) as (keyof Limits)[]).filter((x) => old[x] !== value[x]).map((x) => ({ field: x, before: String(old[x]), after: String(value[x]) })) });
  });
}

/** Largest value of the day, kept long enough to see growth. */
export async function keepDaily(c: Ctx) {
  await c.db.run(
    `insert into metrics_daily (day, metric, dim, value)
     select (at at time zone 'Europe/Berlin')::date, m.metric, '', max(m.value)::bigint from ops_samples s, lateral (values ('ops.db_mb', s.db_mb), ('ops.disk_used_mb', s.disk_total_mb - s.disk_free_mb)) as m (metric, value)
      where at > now() - interval '2 days' and m.value is not null group by 1, 2 on conflict (day, metric, dim) do update set value = greatest(metrics_daily.value, excluded.value)`,
  );
}
