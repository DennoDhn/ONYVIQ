import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ctx } from './ctx';
import { tidyGames } from './games';
import { keepDaily } from './insights';
import { tidyMail } from './mailroom';
import { tidyMarket } from './market';
import { tidyModbot } from './modbot';
import { eraseUser } from './privacy';
import { updateReputation } from './reputation';
import { tidyRooms } from './rooms';
import { tidySignal } from './signal';
import { rollup } from './stats';
import { tidyTickets } from './support';
import { tidyTraffic } from './traffic';
import { tidyTrust } from './trust';

/** Deadlines and retention. Runs hourly in the service; every step is safe to repeat. */
export async function housekeeping(c: Ctx) {
  const { db, cfg } = c;
  const report: Record<string, number> = {};
  report.sessions = await db.run('delete from sessions where expires_at < now()');
  report.tokens = await db.run('delete from email_tokens where expires_at < now()');
  await db.run('delete from throttle where window_ends < now()');
  await db.run('delete from barred_identities where expires_at < now()');

  report.erased = 0;
  for (const u of await db.rows(`select id from users where status = 'deletion_pending' and deletion_at < now() limit 50`)) {
    const r = await eraseUser(c, u.id);
    if (!r.done) continue;
    report.erased++;
    c.people.invalidate(u.id);
    for (const ch of r.channels) c.hub.toChannel(ch, { t: 'resync', c: ch });
  }

  if (cfg.ROOM_RETENTION_DAYS > 0) {
    report.messages = 0;
    // Small batches keep locks short. Reported messages stay until their case is decided.
    for (let i = 0; i < 50; i++) {
      const n = await db.run(
        `delete from messages where id in (select m.id from messages m where m.created_at < now() - make_interval(days => $1) and m.channel_id not like 'dm:%'
           and not exists (select 1 from cases c where c.message_id = m.id and c.status <> 'resolved') limit 1000)`,
        [cfg.ROOM_RETENTION_DAYS],
      );
      report.messages += n;
      if (n < 1000) break;
    }
  }

  // Closed cases lose their quoted content; the decision itself stays traceable in the audit log.
  report.cases = await db.run(
    `delete from cases c where status = 'resolved' and resolved_at < now() - make_interval(days => $1)
       and not exists (select 1 from sanctions s where s.case_id = c.id and s.revoked_at is null and (s.expires_at is null or s.expires_at > now()) and s.kind in ('timeout', 'room-ban', 'restrict', 'suspend'))`,
    [cfg.CASE_RETENTION_DAYS],
  );

  report.notices = await db.run('delete from notices where created_at < now() - make_interval(days => $1)', [cfg.NOTICE_RETENTION_DAYS]);
  await db.run(`delete from error_reports where day < current_date - 30`);
  await db.run(`delete from ops_samples where at < now() - interval '14 days'`);
  await db.run(`delete from community_events where ends_at < now() - interval '30 days'`);
  report.rooms = await tidyRooms(c);
  report.access = await tidyTrust(c);
  report.ranks = await updateReputation(c);
  report.mail = await tidyMail(c);
  report.tickets = await tidyTickets(c);
  await keepDaily(c);
  await rollup(c);
  report.games = await tidyGames(c);
  report.signal = await tidySignal(c);
  report.traffic = await tidyTraffic(c);
  report.market = await tidyMarket(c);
  report.modbot = await tidyModbot(c);
  await db.run(`update profiles set quiet = null where quiet is not null and (quiet->>'until')::float8 < extract(epoch from now()) * 1000`);

  if (cfg.MEDIA_DIR) {
    const gone = await db.rows(`select id from media where removed_at is not null or (created_at < now() - interval '1 day' and not exists (select 1 from messages m where m.media_id = media.id)) limit 500`);
    for (const m of gone) await rm(join(cfg.MEDIA_DIR, m.id), { force: true });
    report.media = await db.run('delete from media where id = any($1) and not exists (select 1 from messages m where m.media_id = media.id)', [gone.map((m) => m.id)]);
  }

  // Sessions that ended without a sign-out lose their open connections.
  const open = c.hub.sessionIds();
  if (open.length) {
    const alive = new Set((await db.rows('select id from sessions where id = any($1) and expires_at > now()', [open])).map((r) => r.id));
    c.hub.closeWhere((x) => !alive.has(x.sessionId));
  }
  return report;
}
