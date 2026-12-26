import { DEFAULT_LAYOUT, TILES, cleanLayout, type DashLayout, type TileId } from '../../src/domain/dashboard';
import type { Quiet } from '../../src/domain/quiet';
import type { Id } from '../../src/domain/types';
import { hiddenRooms } from './access';
import { audit, requirePermission } from './audit';
import { list as events } from './events';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { list as listings } from './market';
import { region } from './personal';
import { basisOf } from './reputation';
import { activity } from './rooms';
import type { Me } from './session';
import { list as traffic } from './traffic';

/** "Mein ONYVIQ": the own arrangement, and in one answer the data of exactly those parts that are shown. */

const defaults = async (q: Q): Promise<DashLayout> => cleanLayout((await q.one(`select value from settings where key = 'dashboard'`))?.value, DEFAULT_LAYOUT);
const usable = (c: Ctx, l: DashLayout): DashLayout => ({ ...l, tiles: l.tiles.filter((t) => !TILES[t].module || c.modules.on(TILES[t].module!)) });

export async function read(c: Ctx, me: Me) {
  const [own, base] = await Promise.all([c.db.one('select layout from user_dashboards where user_id = $1', [me.id]), defaults(c.db)]);
  const layout = usable(c, own ? cleanLayout(own.layout, base) : base);
  const shown = new Set(layout.tiles);
  const has = (...t: TileId[]) => t.some((x) => shown.has(x));
  const place = has('traffic', 'events', 'market', 'ads', 'region') ? await region(c, me) : null;
  const here = place?.region;
  const [roads, next, mine, market, ads, live, progress, last] = await Promise.all([
    has('traffic', 'region') && c.modules.on('traffic') ? traffic(c, me, { region: here, limit: 4 }) : null,
    has('events', 'region') ? events(c, me, { show: 'next', region: here, limit: 4 }) : null,
    has('dates') ? events(c, me, { show: 'mine', limit: 4 }) : null,
    has('market') ? listings(c, me, { show: 'market', region: here, limit: 4 }) : null,
    has('ads') ? listings(c, me, { show: 'ads', region: here, limit: 2 }) : null,
    has('rooms', 'suggested') ? activity(c) : null,
    has('progress') ? basisOf(c, me.id) : null,
    has('global') ? lastWords(c, me) : null,
  ]);
  return {
    layout,
    custom: !!own,
    region: here ?? null,
    traffic: roads?.reports,
    events: next?.events,
    dates: mine?.events,
    market: market?.items,
    ads: ads?.items,
    activity: live,
    progress: progress && { level: progress.level, points: progress.points, rank: progress.rank, line: progress.awards.filter((a) => a.at).length },
    global: last,
  };
}

/** The last three messages of the Global Chat, without those of people this person does not want to read. */
async function lastWords(c: Ctx, me: Me) {
  if ((await hiddenRooms(c.db, me)).includes('global')) return [];
  const rows = await c.db.rows(
    `select m.id, m.text, m.created_at, m.author_id from messages m where m.channel_id = 'global' and m.kind = 'user' and m.deleted is null and m.seq > (select last_seq - 40 from channels where id = 'global')
       and not exists (select 1 from blocks b where b.user_id = $1 and b.target_id = m.author_id) and not exists (select 1 from mutes b where b.user_id = $1 and b.target_id = m.author_id) order by m.seq desc limit 3`,
    [me.id],
  );
  const people = await c.people.load(rows.map((r) => r.author_id as Id).filter(Boolean));
  return rows.reverse().map((r) => ({ id: r.id as Id, nick: people.get(r.author_id)?.nick ?? 'ONYVIQ', text: (r.text as string).replace(/\s+/g, ' ').slice(0, 140), at: r.created_at as number }));
}

export async function save(c: Ctx, me: Me, raw: unknown) {
  const layout = cleanLayout(raw, await defaults(c.db));
  await c.db.run('insert into user_dashboards (user_id, layout) values ($1, $2) on conflict (user_id) do update set layout = $2, updated_at = now()', [me.id, JSON.stringify(layout)]);
  c.hub.toUser(me.id, { t: 'dash' });
}
export async function reset(c: Ctx, me: Me) {
  await c.db.run('delete from user_dashboards where user_id = $1', [me.id]);
  c.hub.toUser(me.id, { t: 'dash' });
}

/* ------------------------------------------------------------- quiet time */

export async function setQuiet(c: Ctx, me: Me, q: { hours: number; pause: boolean; noReactions: boolean; noSystem: boolean; people: Id[] } | null) {
  const quiet: Quiet | null = q && { until: Date.now() + q.hours * 3_600_000, pause: q.pause, noReactions: q.noReactions, noSystem: q.noSystem, people: q.people.filter((p) => p !== me.id) };
  await c.db.run('update profiles set quiet = $2 where user_id = $1', [me.id, quiet && JSON.stringify(quiet)]);
  c.people.invalidate(me.id);
  c.hub.toUser(me.id, { t: 'me' });
  return { quiet };
}

/* ---------------------------------------------------------------- council */

export async function council(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'flags.manage', { action: 'dashboard.read', objectType: 'settings', objectId: 'dashboard' });
  return { layout: await defaults(c.db), custom: (await c.db.one('select count(*) as n from user_dashboards'))!.n as number };
}
export async function setDefault(c: Ctx, me: Me, raw: unknown, reason: string) {
  const entry = { permission: 'flags.manage' as const, action: 'dashboard.default', objectType: 'settings', objectId: 'dashboard', reason };
  await requirePermission(c.db, me, 'flags.manage', entry);
  const [before, layout] = [await defaults(c.db), cleanLayout(raw)];
  await c.db.tx(async (q) => {
    await q.run(`insert into settings (key, value, updated_by) values ('dashboard', $1, $2) on conflict (key) do update set value = $1, updated_by = $2, updated_at = now()`, [JSON.stringify(layout), me.id]);
    await audit(q, me, { ...entry, diff: [{ field: 'tiles', before: before.tiles.join(', '), after: layout.tiles.join(', ') }] });
  });
}
