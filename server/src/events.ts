import type { CommunityEvent, Id } from '../../src/domain/types';
import { hiddenRooms, isSealed, readers } from './access';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { conflict, invalid, notFound } from './errors';
import { note, ring } from './notices';
import { may, type Me } from './session';
import { throttle } from './throttle';

/** Fixed times to meet in a room. Hosts suggest them, the team approves, members can be reminded. */

const SELECT = `select e.*, p.nick from community_events e left join profiles p on p.user_id = e.host_id`;

const toEvent = (r: Record<string, unknown>): CommunityEvent => ({ id: r.id as Id, title: r.title as string, description: r.description as string, roomId: r.room_id as Id, hostNick: (r.nick as string | null) ?? 'ONYVIQ', startsAt: r.starts_at as number, endsAt: r.ends_at as number });

export async function upcoming(c: Ctx, me: Me, hidden?: Id[]) {
  const rows = await c.db.rows(`${SELECT} join rooms r on r.id = e.room_id and r.status = 'active' where e.status = 'approved' and e.ends_at > now() and e.room_id <> all($1) order by e.starts_at limit 20`, [hidden ?? (await hiddenRooms(c.db, me))]);
  const mine = await c.db.rows('select event_id from event_reminders where user_id = $1', [me.id]);
  return { events: rows.map(toEvent), reminders: mine.map((r) => r.event_id as Id) };
}

export async function remind(c: Ctx, me: Me, id: Id, on: boolean) {
  if (!on) return void (await c.db.run('delete from event_reminders where event_id = $1 and user_id = $2', [id, me.id]));
  if (!(await c.db.one(`select 1 from community_events where id = $1 and status = 'approved' and ends_at > now() and room_id <> all($2)`, [id, await hiddenRooms(c.db, me)]))) throw notFound('Diesen Termin gibt es nicht mehr.');
  await c.db.run('insert into event_reminders (event_id, user_id) values ($1, $2) on conflict do nothing', [id, me.id]);
}

const eventsChanged = (c: Ctx) => c.hub.toAll({ t: 'events' });

/** For the team, and for hosts their own room. */
export async function manage(c: Ctx, me: Me) {
  const all = may(me, 'event.approve');
  const rows = await c.db.rows(`${SELECT} where e.status <> 'cancelled' and e.ends_at > now() and ($1 or e.created_by = $2) order by e.starts_at limit 100`, [all, me.id]);
  return { events: rows.map((r) => ({ ...toEvent(r), status: r.status as string, own: r.created_by === me.id })), approve: all };
}

export interface NewEvent {
  title: string;
  description: string;
  roomId: Id;
  startsAt: number;
  hours: number;
}

export async function submit(c: Ctx, me: Me, e: NewEvent) {
  const scope = { kind: 'room' as const, id: e.roomId };
  const approver = may(me, 'event.approve');
  const entry = { action: 'event.submit', objectType: 'event', objectId: e.title, scope };
  if (!approver) await requirePermission(c.db, me, 'event.submit', entry, { scope });
  if (e.startsAt < Date.now() + 5 * 60_000 || e.startsAt > Date.now() + 180 * 86_400_000) throw invalid('Der Beginn muss in der Zukunft liegen, höchstens ein halbes Jahr.');
  const room = await c.db.one(`select * from rooms where id = $1 and status = 'active'`, [e.roomId]);
  if (!room || isSealed(room)) throw notFound('Termine gibt es nur in offenen Räumen.');
  await throttle(c.db, `event:${me.id}`, 20, 86_400);
  const id = await c.db.tx(async (q) => {
    const r = (await q.one(
      `insert into community_events (title, description, room_id, host_id, starts_at, ends_at, status, created_by, decided_by) values ($1, $2, $3, $4, to_timestamp($5::float8 / 1000), to_timestamp($5::float8 / 1000) + make_interval(hours => $6), $7, $4, $8) returning id`,
      [e.title, e.description, e.roomId, me.id, e.startsAt, e.hours, approver ? 'approved' : 'submitted', approver ? me.id : null],
    ))!;
    await audit(q, me, { ...entry, permission: approver ? 'event.approve' : 'event.submit', objectId: r.id });
    return r.id as Id;
  });
  if (approver) eventsChanged(c);
  else c.hub.toAll({ t: 'case' }, (x) => x.team);
  return { id, status: approver ? 'approved' : 'submitted' };
}

export async function decide(c: Ctx, me: Me, id: Id, approve: boolean, reason: string) {
  const e = await c.db.one('select * from community_events where id = $1', [id]);
  const own = e?.created_by === me.id;
  const entry = { permission: 'event.approve' as const, action: approve ? 'event.approve' : 'event.cancel', objectType: 'event', objectId: id, reason };
  // Whoever planned it may also call it off.
  if (approve || !own) await requirePermission(c.db, me, 'event.approve', entry);
  if (!e || e.status === 'cancelled') throw notFound('Diesen Termin gibt es nicht mehr.');
  if (approve && e.status !== 'submitted') throw conflict('Der Termin ist schon freigegeben.');
  const told = new Set<Id>();
  await c.db.tx(async (q) => {
    await q.run('update community_events set status = $2, decided_by = $3 where id = $1', [id, approve ? 'approved' : 'cancelled', me.id]);
    if (!own && e.created_by) {
      await note(q, e.created_by, { kind: 'event', text: approve ? `Dein Termin „${e.title}“ ist freigegeben.` : `Dein Termin „${e.title}“ findet nicht statt: ${reason}`, url: `/rooms/${e.room_id}` });
      told.add(e.created_by);
    }
    if (!approve) {
      for (const r of await q.rows('delete from event_reminders where event_id = $1 returning user_id', [id])) {
        if (told.has(r.user_id) || r.user_id === me.id) continue;
        await note(q, r.user_id, { kind: 'event', text: `„${e.title}“ wurde abgesagt.`, url: `/rooms/${e.room_id}` });
        told.add(r.user_id);
      }
    }
    await audit(q, me, entry);
  });
  told.forEach((u) => ring(c, u));
  eventsChanged(c);
}

/** A quarter of an hour before the start. Each event reminds once, also after a restart. */
export async function sendReminders(c: Ctx): Promise<number> {
  let n = 0;
  for (const e of await c.db.rows(`update community_events set reminded_at = now() where status = 'approved' and reminded_at is null and starts_at < now() + interval '15 minutes' and ends_at > now() returning id, title, room_id`)) {
    const waiting = (await c.db.rows('select user_id from event_reminders where event_id = $1', [e.id])).map((r) => r.user_id as Id);
    for (const user of await readers(c, e.room_id, waiting)) {
      const url = e.room_id === 'global' ? '/global' : `/rooms/${e.room_id}`;
      await note(c.db, user, { kind: 'event', text: `„${e.title}“ beginnt gleich.`, url });
      ring(c, user);
      void c.push.notify(user, 'event', undefined, `#${url}`).catch(() => {});
      n++;
    }
  }
  return n;
}
