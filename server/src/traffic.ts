import type { Id } from '../../src/domain/types';
import { CONFIRMATIONS, DENIALS_TO_END, TRAFFIC, trafficEnd, type TrafficKind, type TrafficReport } from '../../src/domain/traffic';
import { REGIONS } from '../../src/domain/regions';
import { similarity } from '../../src/domain/support';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { cleanLine } from './mailText';
import { note, ring } from './notices';
import { assertMayWrite, isNewcomerRow, may, type Me } from './session';
import { count } from './stats';
import { throttle } from './throttle';

/**
 * Traffic: observations by members that end by themselves, and entries of the team that name an
 * official source. No position of a device is asked for, and nothing is made up: without a report the
 * list is empty.
 */

const SELECT = `select t.*, (select count(*) from traffic_votes v where v.report_id = t.id and v.still) as still, (select count(*) from traffic_votes v where v.report_id = t.id and not v.still) as over,
    (select v.still from traffic_votes v where v.report_id = t.id and v.user_id = $1) as mine from traffic_reports t`;
const toReport = (r: Row, me: Me): TrafficReport => ({
  id: r.id,
  kind: r.kind,
  region: r.region,
  place: r.place,
  details: r.details,
  source: r.source,
  sourceName: r.source_name,
  sourceUrl: r.source_url,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  expiresAt: r.expires_at,
  still: r.still,
  over: r.over,
  own: r.author_id === me.id,
  mine: r.mine ?? undefined,
});

export async function list(c: Ctx, me: Me, o: { region?: string; kind?: TrafficKind; limit?: number }) {
  const rows = await c.db.rows(`${SELECT} where t.status = 'active' and t.expires_at > now() and ($2::text is null or t.region = $2) and ($3::text is null or t.kind = $3) order by (t.source = 'official') desc, t.updated_at desc limit $4`, [me.id, o.region ?? null, o.kind ?? null, o.limit ?? 100]);
  return { reports: rows.map((r) => toReport(r, me)), region: ((await c.db.one('select region from user_regions where user_id = $1', [me.id]))?.region ?? null) as string | null };
}

const changed = (c: Ctx) => c.hub.toAll({ t: 'traffic' });

export interface NewReport {
  kind: TrafficKind;
  region: string;
  place: string;
  details: string;
  /** Only for the team: name and address of the public source. */
  official?: { name: string; url: string; hours: number };
}
export async function create(c: Ctx, me: Me, r: NewReport): Promise<{ id: Id; joined?: boolean }> {
  assertMayWrite(me);
  if (!REGIONS[r.region]) throw invalid('Bitte wähle eine Region.', { fields: { region: 'Bitte wähle eine Region.' } });
  if (r.official) await requirePermission(c.db, me, 'traffic.manage', { action: 'traffic.official', objectType: 'traffic', objectId: r.region });
  else if (!me.actor.roleChecked && isNewcomerRow(me.row)) throw forbidden('Verkehr melden kannst du ab dem zweiten Tag.', 'newcomer');
  const place = cleanLine(r.place, 80);
  if (place.length < 3) throw invalid('Bitte nenne den Ort oder die Straße.', { fields: { place: 'Zum Beispiel: A7, Rendsburg Richtung Norden' } });
  if (!r.official) {
    // Somebody else saw it already: that is a confirmation, not a second entry.
    const same = (await c.db.rows(`select id, place, author_id from traffic_reports where status = 'active' and expires_at > now() and region = $1 and kind = $2`, [r.region, r.kind])).find((x) => similarity(x.place, place) >= 0.75);
    if (same) {
      if (same.author_id !== me.id) await vote(c, me, same.id, true);
      return { id: same.id, joined: true };
    }
    await throttle(c.db, `traffic:${me.id}`, 10, 86_400, 'Für heute sind das genug Meldungen.');
  }
  const end = r.official ? Date.now() + Math.min(r.official.hours, TRAFFIC[r.kind].max) * 3_600_000 : trafficEnd(r.kind, Date.now(), Date.now());
  const row = await c.db.tx(async (q) => {
    const x = (await q.one(
      `insert into traffic_reports (kind, region, place, details, source, source_name, source_url, author_id, expires_at) values ($1, $2, $3, $4, $5, $6, $7, $8, to_timestamp($9::float8 / 1000)) returning id`,
      [r.kind, r.region, place, cleanLine(r.details, 400), r.official ? 'official' : 'member', r.official ? cleanLine(r.official.name, 80) : '', r.official?.url ?? '', me.id, end],
    ))!;
    if (r.official) await audit(q, me, { permission: 'traffic.manage', action: 'traffic.official', objectType: 'traffic', objectId: x.id, reason: `${r.official.name}: ${place}` });
    return x;
  });
  count(c, 'traffic.new', r.official ? 'official' : r.kind);
  if (r.official) await tellRegion(c, row.id);
  changed(c);
  return { id: row.id };
}

/** People of the region who asked for it, once per report, and only when it is confirmed or official. */
async function tellRegion(c: Ctx, id: Id) {
  const r = await c.db.one(`update traffic_reports set told_at = now() where id = $1 and told_at is null and status = 'active' returning kind, region, place, author_id`, [id]);
  if (!r) return;
  const people = await c.db.rows(`select g.user_id from user_regions g join users u on u.id = g.user_id and u.status = 'active' join profiles p on p.user_id = g.user_id where g.region = $1 and (p.prefs->>'notifyTraffic')::boolean and g.user_id is distinct from $2 limit 2000`, [r.region, r.author_id]);
  for (const p of people) {
    await note(c.db, p.user_id, { kind: 'traffic', text: `${TRAFFIC[r.kind as TrafficKind].label}: ${r.place} (${REGIONS[r.region]?.name})`, url: '/verkehr', optional: 'notifyTraffic' });
    ring(c, p.user_id);
  }
}

export async function vote(c: Ctx, me: Me, id: Id, still: boolean) {
  assertMayWrite(me);
  const r = await c.db.one(`select * from traffic_reports where id = $1 and status = 'active' and expires_at > now()`, [id]);
  if (!r) throw notFound('Diese Meldung ist schon beendet.');
  if (r.author_id === me.id) {
    if (still) throw conflict('Das ist deine eigene Meldung.');
    return finish(c, me, id);
  }
  if (r.source === 'official') throw conflict('Amtliche Meldungen beendet das Team.');
  await throttle(c.db, `traffic-vote:${me.id}`, 60, 3600);
  await c.db.tx(async (q) => {
    await q.run('insert into traffic_votes (report_id, user_id, still) values ($1, $2, $3) on conflict (report_id, user_id) do update set still = $3, at = now()', [id, me.id, still]);
    // Only what was said after the last confirmation speaks against it.
    const v = (await q.one(`select count(*) filter (where still) as still, count(*) filter (where not still and at > coalesce((select max(at) from traffic_votes where report_id = $1 and still), '-infinity')) as over from traffic_votes where report_id = $1`, [id]))!;
    if (still) await q.run(`update traffic_reports set updated_at = now(), expires_at = greatest(expires_at, to_timestamp($2::float8 / 1000)) where id = $1`, [id, trafficEnd(r.kind, r.created_at, Date.now())]);
    else if (v.over >= DENIALS_TO_END) await q.run(`update traffic_reports set status = 'over', updated_at = now() where id = $1`, [id]);
  });
  count(c, 'traffic.vote', still ? 'still' : 'over');
  if (still && ((await c.db.one('select count(*) as n from traffic_votes where report_id = $1 and still', [id]))!.n as number) >= CONFIRMATIONS) await tellRegion(c, id);
  changed(c);
}

async function finish(c: Ctx, me: Me, id: Id) {
  await c.db.run(`update traffic_reports set status = 'over', updated_at = now() where id = $1 and author_id = $2`, [id, me.id]);
  changed(c);
}

/** The team ends or removes an entry. */
export async function moderate(c: Ctx, me: Me, id: Id, status: 'over' | 'removed', reason: string) {
  const entry = { permission: 'traffic.manage' as const, action: `traffic.${status}`, objectType: 'traffic', objectId: id, reason };
  await requirePermission(c.db, me, 'traffic.manage', entry);
  await c.db.tx(async (q) => {
    const r = await q.one(`update traffic_reports set status = $2, updated_at = now() where id = $1 and status = 'active' returning author_id, place`, [id, status]);
    if (!r) throw notFound('Diese Meldung ist schon beendet.');
    if (status === 'removed' && r.author_id && r.author_id !== me.id) await note(q, r.author_id, { kind: 'traffic', text: `Deine Verkehrsmeldung „${r.place}“ wurde entfernt: ${reason}`, url: '/verkehr' });
    await audit(q, me, entry);
  });
  changed(c);
}

export async function council(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'traffic.manage', { action: 'traffic.list', objectType: 'traffic', objectId: '*' });
  const rows = await c.db.rows(`${SELECT} where t.created_at > now() - interval '7 days' order by (t.status = 'active' and t.expires_at > now()) desc, t.updated_at desc limit 200`, [me.id]);
  return { reports: rows.map((r) => ({ ...toReport(r, me), status: r.status as string, authorId: (r.author_id ?? undefined) as Id | undefined })), people: await c.people.views(rows.map((r) => r.author_id).filter(Boolean)) };
}

export const mayManage = (me: Me) => may(me, 'traffic.manage');
/** Old observations go completely, votes with them. */
export const tidyTraffic = (c: Ctx) => c.db.run(`delete from traffic_reports where greatest(expires_at, updated_at) < now() - interval '30 days'`);
