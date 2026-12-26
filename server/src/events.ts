import type { CommunityEvent, Id } from '../../src/domain/types';
import type { EventAudience, EventView } from '../../src/domain/events';
import { hiddenRooms, isSealed, readers } from './access';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { clean } from './mailText';
import { note, ring } from './notices';
import { assertMayWrite, isNewcomerRow, may, type Me } from './session';
import { count } from './stats';
import { throttle } from './throttle';

/**
 * Dates to meet: in a room, somewhere outside, or offered by a business. Members suggest them, the team
 * approves. Who stands behind an event is always shown, and nobody sees a list of the people who go.
 */

const SELECT = `select e.*, p.nick, (select count(*) from event_guests g where g.event_id = e.id and g.state = 'going') as going,
    (select g.state from event_guests g where g.event_id = e.id and g.user_id = $1) as mine,
    exists (select 1 from event_reminders r where r.event_id = e.id and r.user_id = $1) as reminder
  from community_events e left join profiles p on p.user_id = e.host_id left join rooms r on r.id = e.room_id`;
/** Approved, not over, and only where the person may read the room. */
const VISIBLE = `(e.room_id is null or (r.status = 'active' and e.room_id <> all($2)))`;

const toEvent = (r: Row, me: Me): EventView => ({
  id: r.id,
  title: r.title,
  description: r.description,
  roomId: r.room_id ?? undefined,
  hostNick: r.nick ?? 'ONYVIQ',
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  audience: r.audience,
  category: r.category,
  region: r.region ?? undefined,
  place: r.place,
  link: r.link,
  provider: r.provider,
  status: r.status,
  note: r.note,
  changedAt: r.changed_at ?? undefined,
  going: r.going,
  mine: r.mine ?? undefined,
  reminder: r.reminder,
  own: r.created_by === me.id,
});

/** Next events inside rooms, for the start of the app. */
export async function upcoming(c: Ctx, me: Me, hidden?: Id[]) {
  const rows = await c.db.rows(`${SELECT} where e.status = 'approved' and e.room_id is not null and e.ends_at > now() and ${VISIBLE} order by e.starts_at limit 20`, [me.id, hidden ?? (await hiddenRooms(c.db, me))]);
  const mine = await c.db.rows('select event_id from event_reminders where user_id = $1', [me.id]);
  return { events: rows.map((r): CommunityEvent => ({ id: r.id, title: r.title, description: r.description, roomId: r.room_id, hostNick: r.nick ?? 'ONYVIQ', startsAt: r.starts_at, endsAt: r.ends_at })), reminders: mine.map((r) => r.event_id as Id) };
}

export interface EventQuery {
  show: 'next' | 'mine' | 'own';
  region?: string;
  category?: string;
  audience?: EventAudience;
  q?: string;
  /** Ends before this time. */
  until?: number;
  limit?: number;
}
export async function list(c: Ctx, me: Me, o: EventQuery): Promise<{ events: EventView[] }> {
  const like = o.q ? `%${o.q.replace(/[\\%_]/g, '\\$&')}%` : null;
  const rows = await c.db.rows(
    `${SELECT} where ${VISIBLE}
       and case $3 when 'next' then e.status = 'approved' and e.ends_at > now()
                   when 'own' then e.created_by = $1 and e.ends_at > now() - interval '30 days'
                   else e.ends_at > now() - interval '1 day' and e.status <> 'submitted' and (exists (select 1 from event_guests g where g.event_id = e.id and g.user_id = $1) or exists (select 1 from event_reminders m where m.event_id = e.id and m.user_id = $1)) end
       and ($4::text is null or e.region = $4 or (e.region is null and e.room_id is not null)) and ($5::text is null or e.category = $5) and ($6::text is null or e.audience = $6)
       and ($7::text is null or e.title ilike $7 or e.place ilike $7 or e.description ilike $7) and ($8::float8 is null or e.starts_at < to_timestamp($8 / 1000))
     order by e.starts_at limit $9`,
    [me.id, await hiddenRooms(c.db, me), o.show, o.region ?? null, o.category ?? null, o.audience ?? null, like, o.until ?? null, o.limit ?? 100],
  );
  return { events: rows.map((r) => toEvent(r, me)) };
}

async function visible(c: Ctx, me: Me, id: Id) {
  const r = await c.db.one(`${SELECT} where e.id = $3 and e.status = 'approved' and e.ends_at > now() and ${VISIBLE}`, [me.id, await hiddenRooms(c.db, me), id]);
  if (!r) throw notFound('Diesen Termin gibt es nicht mehr.');
  return r;
}

export async function remind(c: Ctx, me: Me, id: Id, on: boolean) {
  if (!on) return void (await c.db.run('delete from event_reminders where event_id = $1 and user_id = $2', [id, me.id]));
  await visible(c, me, id);
  await c.db.run('insert into event_reminders (event_id, user_id) values ($1, $2) on conflict do nothing', [id, me.id]);
}

/** Going, remembered, or neither. Whoever goes is reminded, and can switch that off. */
export async function attend(c: Ctx, me: Me, id: Id, state: 'going' | 'saved' | null) {
  if (!state) return void (await c.db.run('delete from event_guests where event_id = $1 and user_id = $2', [id, me.id]));
  await visible(c, me, id);
  await c.db.run('insert into event_guests (event_id, user_id, state) values ($1, $2, $3) on conflict (event_id, user_id) do update set state = $3, at = now()', [id, me.id, state]);
  if (state === 'going') await c.db.run('insert into event_reminders (event_id, user_id) values ($1, $2) on conflict do nothing', [id, me.id]);
  count(c, 'event.answer', state);
}

const eventsChanged = (c: Ctx) => c.hub.toAll({ t: 'events' });

/** For the team, and for hosts their own room. */
export async function manage(c: Ctx, me: Me) {
  const all = may(me, 'event.approve');
  const rows = await c.db.rows(`${SELECT} where e.status <> 'cancelled' and e.ends_at > now() and ($2 or e.created_by = $1) order by (e.status = 'submitted') desc, e.starts_at limit 200`, [me.id, all]);
  return { events: rows.map((r) => toEvent(r, me)), approve: all };
}

export interface NewEvent {
  title: string;
  description: string;
  roomId?: Id;
  startsAt: number;
  hours: number;
  audience?: EventAudience;
  category?: string;
  region?: string;
  place?: string;
  link?: string;
  provider?: string;
}

function checkTimes(startsAt: number) {
  if (startsAt < Date.now() + 5 * 60_000 || startsAt > Date.now() + 180 * 86_400_000) throw invalid('Der Beginn muss in der Zukunft liegen, höchstens ein halbes Jahr.');
}
async function checkRoom(q: Q, id: Id | undefined) {
  if (!id) return;
  const room = await q.one(`select * from rooms where id = $1 and status = 'active'`, [id]);
  if (!room || isSealed(room)) throw notFound('Termine gibt es nur in offenen Räumen.');
}

/** `council`: the way in for hosts and event managers. Everybody else suggests, and the team decides. */
export async function submit(c: Ctx, me: Me, e: NewEvent, council = false) {
  const scope = { kind: 'room' as const, id: e.roomId };
  const approver = may(me, 'event.approve');
  const audience = e.audience ?? 'room';
  const entry = { action: 'event.submit', objectType: 'event', objectId: e.title, scope };
  if (council && !approver) await requirePermission(c.db, me, 'event.submit', entry, { scope });
  assertMayWrite(me);
  if (!council && !me.actor.roleChecked && isNewcomerRow(me.row)) throw forbidden('Termine kannst du ab dem zweiten Tag vorschlagen.', 'newcomer');
  if (audience === 'room' && !e.roomId) throw invalid('Bitte wähle einen Raum.', { fields: { roomId: 'Bitte wähle einen Raum.' } });
  if (audience !== 'room' && !e.place?.trim()) throw invalid('Bitte gib einen Ort an.', { fields: { place: 'Bitte gib einen Ort an.' } });
  if (audience === 'commercial' && (e.provider?.trim().length ?? 0) < 3) throw invalid('Gewerbliche Termine brauchen die Angabe des Anbieters.', { fields: { provider: 'Name und Ort des Anbieters' } });
  checkTimes(e.startsAt);
  await checkRoom(c.db, e.roomId);
  await throttle(c.db, `event:${me.id}`, council ? 20 : 5, 86_400, 'Für heute sind das genug Vorschläge.');
  // Paid events are always looked at by somebody else.
  const direct = approver && audience !== 'commercial';
  const id = await c.db.tx(async (q) => {
    const r = (await q.one(
      `insert into community_events (title, description, room_id, host_id, starts_at, ends_at, status, created_by, decided_by, audience, category, region, place, link, provider)
       values ($1, $2, $3, $4, to_timestamp($5::float8 / 1000), to_timestamp($5::float8 / 1000) + make_interval(hours => $6), $7, $4, $8, $9, $10, $11, $12, $13, $14) returning id`,
      [clean(e.title), clean(e.description), e.roomId ?? null, me.id, e.startsAt, e.hours, direct ? 'approved' : 'submitted', direct ? me.id : null, audience, e.category ?? 'treffen', e.region ?? null, clean(e.place ?? ''), e.link ?? '', clean(e.provider ?? '')],
    ))!;
    await audit(q, me, { ...entry, permission: approver ? 'event.approve' : 'event.submit', objectId: r.id });
    return r.id as Id;
  });
  if (direct) eventsChanged(c);
  else c.hub.toAll({ t: 'case' }, (x) => x.team);
  return { id, status: direct ? 'approved' : 'submitted' };
}

async function guests(q: Q, id: Id, except: Id): Promise<Id[]> {
  return (await q.rows('select user_id from event_guests where event_id = $1 union select user_id from event_reminders where event_id = $1', [id])).map((r) => r.user_id as Id).filter((u) => u !== except);
}

/** A new time or place. Everybody who has it in their list learns about it. */
export async function change(c: Ctx, me: Me, id: Id, p: { startsAt?: number; hours?: number; place?: string; description?: string; note: string }) {
  const e = await c.db.one('select * from community_events where id = $1', [id]);
  if (!e || (e.created_by !== me.id && !may(me, 'event.approve'))) throw notFound('Diesen Termin gibt es nicht mehr.');
  if (e.status === 'cancelled' || e.ends_at < Date.now()) throw conflict('Dieser Termin ist vorbei oder abgesagt.');
  if (p.startsAt !== undefined) checkTimes(p.startsAt);
  // A commercial event with other content is a new decision for the team.
  const again = e.audience === 'commercial' && p.description !== undefined && e.status === 'approved';
  const told = await c.db.tx(async (q) => {
    await q.run(
      `update community_events set starts_at = coalesce(to_timestamp($2::float8 / 1000), starts_at),
         ends_at = coalesce(to_timestamp($2::float8 / 1000), starts_at) + coalesce(make_interval(hours => $3), ends_at - starts_at),
         place = coalesce($4, place), description = coalesce($5, description), note = $6, changed_at = now(), reminded_at = case when $2 is null then reminded_at end, status = case when $7 then 'submitted' else status end where id = $1`,
      [id, p.startsAt ?? null, p.hours ?? null, p.place === undefined ? null : clean(p.place), p.description === undefined ? null : clean(p.description), clean(p.note), again],
    );
    await audit(q, me, { permission: 'event.submit', action: 'event.change', objectType: 'event', objectId: id, reason: p.note });
    const list = e.status === 'approved' ? await guests(q, id, me.id) : [];
    for (const u of list) await note(q, u, { kind: 'event', text: `„${e.title}“ wurde geändert: ${p.note}`, url: '/termine', roomId: e.room_id ?? undefined, optional: 'notifyEvents' });
    return list;
  });
  told.forEach((u) => ring(c, u));
  eventsChanged(c);
}

export async function decide(c: Ctx, me: Me, id: Id, approve: boolean, reason: string) {
  const e = await c.db.one('select * from community_events where id = $1', [id]);
  const own = e?.created_by === me.id;
  const entry = { permission: 'event.approve' as const, action: approve ? 'event.approve' : 'event.cancel', objectType: 'event', objectId: id, reason };
  // Whoever planned it may also call it off.
  if (approve || !own) await requirePermission(c.db, me, 'event.approve', entry);
  if (!e || e.status === 'cancelled') throw notFound('Diesen Termin gibt es nicht mehr.');
  if (approve && e.status !== 'submitted') throw conflict('Der Termin ist schon freigegeben.');
  if (approve && own && e.audience === 'commercial') throw forbidden('Gewerbliche Termine gibt eine andere Person frei.');
  const url = e.room_id && e.audience === 'room' ? `/rooms/${e.room_id}` : '/termine';
  const told = new Set<Id>();
  await c.db.tx(async (q) => {
    await q.run('update community_events set status = $2, decided_by = $3, note = case when $4 then note else $5 end where id = $1', [id, approve ? 'approved' : 'cancelled', me.id, approve, reason.slice(0, 300)]);
    if (!own && e.created_by) {
      await note(q, e.created_by, { kind: 'event', text: approve ? `Dein Termin „${e.title}“ ist freigegeben.` : `Dein Termin „${e.title}“ findet nicht statt: ${reason}`, url });
      told.add(e.created_by);
    }
    if (!approve) {
      // A cancellation reaches everybody who counts on it, whatever they have switched off.
      for (const u of await guests(q, id, me.id)) {
        if (told.has(u)) continue;
        await note(q, u, { kind: 'event', text: `„${e.title}“ wurde abgesagt.`, url });
        told.add(u);
      }
      await q.run('delete from event_reminders where event_id = $1', [id]);
    }
    await audit(q, me, entry);
  });
  told.forEach((u) => ring(c, u));
  eventsChanged(c);
}

/** A quarter of an hour before the start. Each event reminds once, also after a restart. */
export async function sendReminders(c: Ctx): Promise<number> {
  let n = 0;
  for (const e of await c.db.rows(`update community_events set reminded_at = now() where status = 'approved' and reminded_at is null and starts_at < now() + interval '15 minutes' and ends_at > now() returning id, title, room_id, audience`)) {
    const waiting = (await c.db.rows('select user_id from event_reminders where event_id = $1', [e.id])).map((r) => r.user_id as Id);
    for (const user of e.room_id ? await readers(c, e.room_id, waiting) : waiting) {
      const url = !e.room_id || e.audience !== 'room' ? '/termine' : e.room_id === 'global' ? '/global' : `/rooms/${e.room_id}`;
      await note(c.db, user, { kind: 'event', text: `„${e.title}“ beginnt gleich.`, url });
      ring(c, user);
      void c.push.notify(user, 'event', undefined, `#${url}`).catch(() => {});
      n++;
    }
  }
  return n;
}
