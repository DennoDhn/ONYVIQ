import type { Ctx } from './ctx';
import { templates } from './mailTemplates';
import { berlinDay, berlinHour } from './stats';

/** One mail a day for those who asked for it, at a quiet hour, and only when something has been waiting for a while. */
export async function digest(c: Ctx, now = Date.now()) {
  if (!c.mail.enabled || berlinHour(now) !== '18') return;
  const rows = await c.db.rows(
    `select u.id, u.email, count(n.id) as n from users u join profiles p on p.user_id = u.id join notices n on n.user_id = u.id
      where p.prefs ->> 'mailDigest' = 'true' and u.status = 'active' and u.email_verified_at is not null and n.seen_at is null and n.created_at < now() - interval '3 hours' and n.created_at > now() - interval '7 days'
        and not exists (select 1 from sessions s where s.user_id = u.id and s.seen_at > now() - interval '3 hours')
        and not exists (select 1 from mail_outbox m where m.user_id = u.id and m.kind = 'digest' and m.created_at > n.created_at)
      group by u.id, u.email limit 500`,
  );
  for (const r of rows) await c.mail.add(c.db, { key: `digest:${r.id}:${berlinDay(now)}`, kind: 'digest', to: r.email, userId: r.id, priority: 7, hours: 12, content: templates.digest(r.n, c.cfg.APP_ORIGIN) });
  await c.mail.kick();
}
