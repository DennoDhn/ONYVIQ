import { checkRegion, type UserRegion } from '../../src/domain/regions';
import type { Id } from '../../src/domain/types';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { invalid } from './errors';
import type { Me } from './session';
import { count, parseAgent } from './stats';

/* ---------------------------------------------------------------- region */

export async function region(c: Ctx, me: Me): Promise<UserRegion | null> {
  const r = await c.db.one('select country, region, postcode, city, district from user_regions where user_id = $1', [me.id]);
  return r ? { country: r.country, region: r.region ?? undefined, postcode: r.postcode ?? undefined, city: r.city ?? undefined, district: r.district ?? undefined } : null;
}
export async function setRegion(c: Ctx, me: Me, r: UserRegion) {
  const fields = checkRegion(r);
  if (Object.keys(fields).length) throw invalid('Bitte prüfe deine Angaben.', { fields });
  await storeRegion(c.db, me.id, r);
}
export const storeRegion = (q: Q, userId: Id, r: UserRegion) =>
  q.run(
    `insert into user_regions (user_id, country, region, postcode, city, district) values ($1, $2, $3, $4, $5, $6)
     on conflict (user_id) do update set country = $2, region = $3, postcode = $4, city = $5, district = $6, updated_at = now()`,
    [userId, r.country, r.region || null, r.postcode || null, r.city?.trim() || null, r.district?.trim() || null],
  );
export const clearRegion = async (c: Ctx, me: Me) => void (await c.db.run('delete from user_regions where user_id = $1', [me.id]));

/* ------------------------------------------------------------ first steps */

/** How far somebody got. Only the furthest step is kept, so looking at it again changes nothing. */
export async function onboarding(c: Ctx, me: Me, o: { step: number; done?: 'finished' | 'skipped' }) {
  await c.db.run(
    `insert into onboarding (user_id, step, finished_at, skipped_at) values ($1, $2, case when $3 = 'finished' then now() end, case when $3 = 'skipped' then now() end)
     on conflict (user_id) do update set step = greatest(onboarding.step, $2), finished_at = coalesce(onboarding.finished_at, excluded.finished_at), skipped_at = case when onboarding.finished_at is null then coalesce(onboarding.skipped_at, excluded.skipped_at) end`,
    [me.id, o.step, o.done ?? null],
  );
  if (o.done) await c.db.run('update profiles set welcomed_at = coalesce(welcomed_at, now()) where user_id = $1', [me.id]);
}

/* ---------------------------------------------------------------- counting */

export const COUNTED = ['start', 'landing', 'register-open', 'install-offer', 'install-done', 'install-help', 'update-shown', 'update-done', 'sw-failed', 'live-lost', 'live-failed', 'overflow'] as const;
export interface Beacon {
  event: (typeof COUNTED)[number];
  screen?: 'xs' | 's' | 'm' | 'l' | 'xl';
  touch?: boolean;
  standalone?: boolean;
  version?: string;
}
/** One signal of the app. It carries no id, and the address it came from is not stored. */
export function beacon(c: Ctx, b: Beacon, ua: string | undefined, member: boolean) {
  if (b.event !== 'start') return count(c, `app.${b.event}`, b.event === 'overflow' ? (b.screen ?? '') : '');
  const a = parseAgent(ua);
  count(c, 'visit', member ? 'member' : 'guest');
  count(c, 'visit.hour', new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(Date.now()).slice(0, 2));
  count(c, 'visit.os', a.os);
  count(c, 'visit.browser', a.browser);
  count(c, 'visit.mode', b.standalone ? 'app' : 'browser');
  if (b.screen) count(c, 'visit.screen', b.screen);
  count(c, 'visit.device', !b.touch ? 'desktop' : b.screen === 'xs' || b.screen === 's' ? 'phone' : 'tablet');
  if (b.version && /^\d+\.\d+\.\d+$/.test(b.version)) count(c, 'visit.version', b.version);
}
