import type { Id } from '../../src/domain/types';
import type { Ctx } from './ctx';

/**
 * Counting without persons. Numbers are collected in memory and added to the day once a minute.
 * What each number means, and what it does not, is described in docs/INSIGHTS.md.
 */
export const HTTP_STEPS = [25, 50, 100, 250, 500, 1000, 2500, 5000] as const;
/** The day of the platform, not of the server clock. */
export const berlinDay = (t = Date.now()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(t);
export const berlinHour = (t = Date.now()) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(t).slice(0, 2);

const MAX_KEYS = 2000;

export class Stats {
  private sums = new Map<string, number>();
  private seen = new Set<string>();
  private seenDay = '';
  /** Response times since the last sample. */
  private steps = new Array<number>(HTTP_STEPS.length + 1).fill(0);

  constructor(private on: () => boolean) {}

  add(metric: string, dim = '', n = 1) {
    if (!this.on()) return;
    const key = `${berlinDay()}|${metric}|${dim.slice(0, 60)}`;
    if (!this.sums.has(key) && this.sums.size >= MAX_KEYS) return;
    this.sums.set(key, (this.sums.get(key) ?? 0) + n);
  }

  http(status: number, ms: number) {
    let i = HTTP_STEPS.findIndex((s) => ms <= s);
    if (i < 0) i = HTTP_STEPS.length;
    this.steps[i]!++;
    this.add('http.status', `${Math.floor(status / 100)}xx`);
    this.add('http.ms', i < HTTP_STEPS.length ? String(HTTP_STEPS[i]) : 'more');
  }
  /** Upper edge of the step that holds the slowest 5 percent, and the number of requests. Starts anew. */
  takeWindow(): { p95: number; requests: number } {
    const r = { p95: quantile(this.steps, 0.95), requests: this.steps.reduce((a, b) => a + b, 0) };
    this.steps.fill(0);
    return r;
  }

  /** Somebody used the app today. Kept as a keyed hash for 35 days; members can object in their settings. */
  async active(c: Ctx, user: { id: Id; createdAt: number; counted: boolean }) {
    if (!this.on() || !user.counted) return;
    const day = berlinDay();
    if (day !== this.seenDay) [this.seenDay, this.seen] = [day, new Set()];
    if (this.seen.has(user.id)) return;
    this.seen.add(user.id);
    await c.db.run('insert into active_days (day, who, age) values ($1, $2, greatest(0, $1::date - $3::date)) on conflict do nothing', [day, c.keys.pseudonym('active', user.id), berlinDay(user.createdAt)]).catch((e: Error) => c.log.warn({ err: e.message }, 'activity not counted'));
  }

  async flush(c: Ctx) {
    if (!this.sums.size) return;
    const rows = [...this.sums].map(([k, n]) => [...k.split('|'), n] as [string, string, string, number]);
    this.sums = new Map();
    try {
      await c.db.run(
        `insert into metrics_daily (day, metric, dim, value) select * from unnest($1::date[], $2::text[], $3::text[], $4::bigint[]) on conflict (day, metric, dim) do update set value = metrics_daily.value + excluded.value`,
        [rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2]), rows.map((r) => r[3])],
      );
    } catch (e) {
      // Kept for the next minute instead of lost.
      for (const [d, m, x, n] of rows) this.sums.set(`${d}|${m}|${x}`, (this.sums.get(`${d}|${m}|${x}`) ?? 0) + n);
      throw e;
    }
  }
}

export function quantile(steps: number[], q: number): number {
  const all = steps.reduce((a, b) => a + b, 0);
  let sum = 0;
  for (let i = 0; i < steps.length; i++) {
    sum += steps[i]!;
    if (all && sum >= all * q) return HTTP_STEPS[i] ?? 10_000;
  }
  return 0;
}

export const count = (c: Pick<Ctx, 'stats'>, metric: string, dim = '', n = 1) => c.stats.add(metric, dim, n);

/** Coarse class of system and browser. Never the whole line, never a combination of the two. */
export function parseAgent(ua = ''): { os: string; browser: string } {
  const major = (re: RegExp) => re.exec(ua)?.[1];
  const touchMac = /Macintosh/.test(ua) && /Mobile\//.test(ua);
  const ios = major(/(?:iPhone )?OS (\d+)[_\d]* like Mac/);
  const os = /iPhone|iPod/.test(ua) ? `iOS ${ios ?? ''}` : /iPad/.test(ua) || touchMac ? `iPadOS ${ios ?? ''}` : /Android/.test(ua) ? `Android ${major(/Android (\d+)/) ?? ''}` : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Sonstige';
  const names: [string, RegExp][] = [
    ['Edge', /Edg(?:A|iOS)?\/(\d+)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Opera', /(?:OPR|OPT)\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari/],
    // An installed app on iPhone names no version of Safari.
    ['Safari (App)', /(AppleWebKit)\/[\d.]+ \(KHTML, like Gecko\) Mobile\/\w+$/],
  ];
  const hit = names.find(([, re]) => re.test(ua));
  const v = hit && major(hit[1]);
  return { os: os.trim(), browser: hit ? `${hit[0]}${v && /^\d+$/.test(v) ? ` ${v}` : ''}` : 'Sonstige' };
}

/**
 * Sums that need the tables: people per day, week and month, and the use of open rooms. Repeated every
 * hour for today and yesterday. Private conversations and protected rooms are not looked at.
 */
export async function rollup(c: Ctx) {
  if (!c.modules.on('insights')) return;
  for (const back of [1, 0]) {
    const day = berlinDay(Date.now() - back * 86_400_000);
    await c.db.tx(async (q) => {
      const put = (metric: string, dim: string, value: number) => q.run('insert into metrics_daily (day, metric, dim, value) values ($1, $2, $3, $4) on conflict (day, metric, dim) do update set value = excluded.value', [day, metric, dim, value]);
      const a = (await q.one(
        `select count(distinct who) filter (where day = $1) as d, count(distinct who) filter (where day > $1::date - 7) as w, count(distinct who) filter (where day > $1::date - 30) as m, count(*) filter (where day = $1 and age = 0) as fresh
           from active_days where day > $1::date - 30 and day <= $1`, [day]))!;
      await put('active.day', '', a.d);
      await put('active.week', '', a.w);
      await put('active.month', '', a.m);
      await put('active.new', '', a.fresh);
      const rooms = await q.rows(
        `select m.channel_id as id, count(*) as n, count(distinct m.author_id) as writers from messages m join rooms r on r.id = m.channel_id
          where r.kind in ('open', 'moderated') and r.area_id is null and m.kind = 'user' and m.created_at >= $1::date::timestamp at time zone 'Europe/Berlin' and m.created_at < ($1::date + 1)::timestamp at time zone 'Europe/Berlin' group by m.channel_id`, [day]);
      for (const r of rooms) {
        await put('room.messages', r.id, r.n);
        await put('room.writers', r.id, r.writers);
      }
      await put('messages.open', '', rooms.reduce((s, r) => s + (r.n as number), 0));
      if (!back) for (const r of await q.rows(`select r.id, count(m.user_id) as n from rooms r left join room_members m on m.room_id = r.id where r.kind in ('open', 'moderated') and r.area_id is null and r.status = 'active' group by r.id`)) await put('room.members', r.id, r.n);
      if (!back) await put('members', '', (await q.one(`select count(*) as n from users where status = 'active' and waiting_since is null`))!.n);
    });
  }
  await c.db.run('delete from active_days where day < current_date - 35');
  await c.db.run('delete from metrics_daily where day < current_date - $1::int', [c.cfg.METRICS_RETENTION_DAYS]);
}
