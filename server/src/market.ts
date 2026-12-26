import type { Id } from '../../src/domain/types';
import { AD_CATEGORIES, LISTING_STATUS, MARKET_CATEGORIES, MAX_LISTINGS, needsLook, sameListing, type Listing, type ListingKind } from '../../src/domain/market';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import type { Row } from './db';
import { AppError, conflict, forbidden, invalid, notFound } from './errors';
import { clean, cleanLine } from './mailText';
import { note, ring } from './notices';
import { assertMayWrite, isNewcomerRow, may, type Me } from './session';
import { count } from './stats';
import { throttle } from './throttle';

/**
 * Market: private offers and requests, and apart from them labelled advertising. ONYVIQ brings people
 * together and takes no part in a sale: no payment, no fee, no ranking by what somebody clicked.
 * Advertising names its provider, is released by a second person and never appears in a chat.
 */

const toListing = (r: Row, me: Me): Listing => ({
  id: r.id,
  kind: r.kind,
  category: r.category,
  title: r.title,
  body: r.body,
  price: r.price,
  region: r.region ?? undefined,
  city: r.city,
  provider: r.provider,
  link: r.link,
  status: r.status,
  reason: r.author_id === me.id ? r.reason : '',
  authorId: r.author_id,
  startsAt: r.starts_at ?? undefined,
  expiresAt: r.expires_at ?? undefined,
  own: r.author_id === me.id,
});

/** Newest first. The order is the same for everybody. */
export async function list(c: Ctx, me: Me, o: { show: 'market' | 'ads' | 'own'; kind?: ListingKind; category?: string; region?: string; q?: string; before?: number; limit?: number }) {
  if (o.show === 'ads' && !c.modules.on('ads')) return { items: [], people: [] };
  const like = o.q ? `%${o.q.replace(/[\\%_]/g, '\\$&')}%` : null;
  const rows = await c.db.rows(
    `select l.* from listings l join users u on u.id = l.author_id and u.status = 'active'
      where case $2 when 'own' then l.author_id = $1 when 'ads' then l.kind = 'ad' else l.kind <> 'ad' end
        and ($2 = 'own' or (l.status = 'active' and l.expires_at > now() and l.starts_at <= now()
             and not exists (select 1 from blocks b where (b.user_id = $1 and b.target_id = l.author_id) or (b.user_id = l.author_id and b.target_id = $1))))
        and ($3::text is null or l.kind = $3) and ($4::text is null or l.category = $4) and ($5::text is null or l.region = $5) and ($6::text is null or l.title ilike $6 or l.body ilike $6 or l.city ilike $6)
        and ($7::float8 is null or coalesce(l.starts_at, l.created_at) < to_timestamp($7 / 1000))
      order by coalesce(l.starts_at, l.created_at) desc limit $8`,
    [me.id, o.show, o.kind ?? null, o.category ?? null, o.region ?? null, like, o.before ?? null, o.limit ?? 40],
  );
  return { items: rows.map((r) => toListing(r, me)), people: await c.people.views(rows.map((r) => r.author_id)) };
}

export interface ListingInput {
  kind: ListingKind;
  category: string;
  title: string;
  body: string;
  price: string;
  region?: string;
  city: string;
  provider: string;
  link: string;
  days: number;
}

function check(c: Ctx, l: ListingInput) {
  const ad = l.kind === 'ad';
  if (ad && !c.modules.on('ads')) throw new AppError(503, 'module_off', 'Anzeigen sind gerade nicht freigegeben.');
  if (!Object.hasOwn(ad ? AD_CATEGORIES : MARKET_CATEGORIES, l.category)) throw invalid('Bitte wähle eine Kategorie.', { fields: { category: 'Bitte wähle eine Kategorie.' } });
  if (ad && l.provider.trim().length < 10) throw invalid('Eine Anzeige braucht Name und Anschrift des Anbieters.', { fields: { provider: 'Name und ladungsfähige Anschrift' } });
  if (!ad && l.link) throw invalid('Private Angebote brauchen keinen Link. Interessierte schreiben dir über ONYVIQ.', { fields: { link: 'Hier nicht möglich' } });
}

export async function save(c: Ctx, me: Me, l: ListingInput, id?: Id) {
  assertMayWrite(me);
  check(c, l);
  const old = id ? await c.db.one('select * from listings where id = $1 and author_id = $2', [id, me.id]) : undefined;
  if (id && !old) throw notFound('Diesen Eintrag gibt es nicht.');
  if (old && old.kind !== l.kind && (old.kind === 'ad' || l.kind === 'ad')) throw invalid('Aus einer Anzeige wird kein privates Angebot, und umgekehrt.');
  if (!old) {
    if (!me.actor.roleChecked && isNewcomerRow(me.row)) throw forbidden('Einträge kannst du ab dem zweiten Tag anlegen.', 'newcomer');
    const mine = await c.db.rows(`select title from listings where author_id = $1 and status in ('review', 'active', 'paused')`, [me.id]);
    if (mine.length >= MAX_LISTINGS) throw conflict(`Mehr als ${MAX_LISTINGS} Einträge gleichzeitig sind für private Zwecke nicht vorgesehen.`);
    if (mine.some((m) => sameListing(m.title, l.title))) throw conflict('Einen fast gleichen Eintrag hast du schon.');
    await throttle(c.db, `listing:${me.id}`, 10, 86_400, 'Für heute sind das genug Einträge.');
  }
  const text = `${l.title}\n${l.body}\n${l.price}`;
  // First entry, certain words, phone numbers: a person has a look. Advertising always waits for that.
  const known = !!(await c.db.one(`select 1 from listings where author_id = $1 and decided_by is not null and status in ('active', 'ended', 'paused') limit 1`, [me.id]));
  const review = l.kind === 'ad' || needsLook(text) || !known;
  const values = [l.kind, l.category, cleanLine(l.title, 80), clean(l.body).trim(), cleanLine(l.price, 40), l.region ?? null, cleanLine(l.city, 60), cleanLine(l.provider, 200), l.link, review ? 'review' : 'active', l.days];
  const row = old
    ? await c.db.one(
        `update listings set kind = $2, category = $3, title = $4, body = $5, price = $6, region = $7, city = $8, provider = $9, link = $10, status = $11::text, days = $12::int, reason = '', updated_at = now(), decided_by = case when $11::text = 'review' then null else decided_by end,
           starts_at = case when $11::text = 'active' then coalesce(starts_at, now()) end, expires_at = case when $11::text = 'active' then now() + make_interval(days => $12::int) end where id = $1 returning id`, [old.id, ...values])
    : await c.db.one(
        `insert into listings (kind, category, title, body, price, region, city, provider, link, status, days, author_id, starts_at, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::text, $11::int, $12, case when $10::text = 'active' then now() end, case when $10::text = 'active' then now() + make_interval(days => $11::int) end) returning id`, [...values, me.id]);
  if (review) c.hub.toAll({ t: 'case' }, (x) => x.team);
  if (!old) count(c, 'market.new', l.kind);
  return { id: row!.id as Id, status: review ? 'review' : 'active' };
}

/** Pause, go on, extend or end the own entry. */
export async function manage(c: Ctx, me: Me, id: Id, action: 'pause' | 'resume' | 'extend' | 'end') {
  const r = await c.db.one('select * from listings where id = $1 and author_id = $2', [id, me.id]);
  if (!r) throw notFound('Diesen Eintrag gibt es nicht.');
  if (action === 'end') return void (await c.db.run(`update listings set status = 'ended', updated_at = now() where id = $1`, [id]));
  if (action === 'pause' && r.status === 'active') return void (await c.db.run(`update listings set status = 'paused', updated_at = now() where id = $1`, [id]));
  // What was approved once may go on. An ad starts a new period only after a new look at it.
  if (action === 'resume' && r.status === 'paused' && r.expires_at > Date.now()) return void (await c.db.run(`update listings set status = 'active', updated_at = now() where id = $1`, [id]));
  if (action === 'extend' && ['active', 'ended', 'paused'].includes(r.status) && r.starts_at) {
    if (r.kind === 'ad') return void (await c.db.run(`update listings set status = 'review', decided_by = null, updated_at = now() where id = $1`, [id]));
    return void (await c.db.run(`update listings set status = 'active', expires_at = now() + make_interval(days => days), updated_at = now() where id = $1`, [id]));
  }
  throw conflict('Das ist gerade nicht möglich.');
}

/* ---------------------------------------------------------------- council */

export async function council(c: Ctx, me: Me, show: 'review' | 'active' | 'all') {
  await requirePermission(c.db, me, 'market.review', { action: 'listing.list', objectType: 'listing', objectId: '*' });
  const rows = await c.db.rows(`select * from listings where ($1 = 'all' or status = $1) and author_id <> $2 order by (status = 'review') desc, updated_at desc limit 200`, [show, me.id]);
  return { items: rows.map((r) => ({ ...toListing(r, me), reason: r.reason as string, flagged: needsLook(`${r.title}\n${r.body}\n${r.price}`), days: r.days as number })), people: await c.people.views(rows.map((r) => r.author_id)), ads: may(me, 'ads.release') };
}

export async function decide(c: Ctx, me: Me, id: Id, approve: boolean, reason: string) {
  const r = await c.db.one('select * from listings where id = $1', [id]);
  const permission = r?.kind === 'ad' ? ('ads.release' as const) : ('market.review' as const);
  const entry = { permission, action: approve ? 'listing.release' : 'listing.reject', objectType: 'listing', objectId: id, reason };
  await requirePermission(c.db, me, permission, entry);
  if (!r) throw notFound('Diesen Eintrag gibt es nicht.');
  if (r.author_id === me.id) throw forbidden('Über eigene Einträge entscheidet eine andere Person.');
  if (approve && r.status !== 'review') throw conflict('Dieser Eintrag wartet nicht mehr auf eine Prüfung.');
  if (!approve && !['review', 'active', 'paused'].includes(r.status)) throw conflict('Dieser Eintrag ist schon beendet.');
  if (approve && r.kind === 'ad' && !c.modules.on('ads')) throw conflict('Anzeigen sind gerade nicht freigegeben.');
  await c.db.tx(async (q) => {
    await q.run(`update listings set status = $2::text, reason = $3, decided_by = $4, updated_at = now(), starts_at = case when $2::text = 'active' then now() else starts_at end, expires_at = case when $2::text = 'active' then now() + make_interval(days => days) else expires_at end where id = $1`, [id, approve ? 'active' : 'rejected', approve ? '' : reason.slice(0, 300), me.id]);
    await note(q, r.author_id, { kind: 'market', text: approve ? `„${r.title}“ ist veröffentlicht.` : `„${r.title}“: ${LISTING_STATUS.rejected}. ${reason}`, url: '/markt' });
    await audit(q, me, entry);
  });
  ring(c, r.author_id);
}

export async function tidyMarket(c: Ctx): Promise<number> {
  for (const r of await c.db.rows(`update listings set status = 'ended', updated_at = now() where status in ('active', 'paused') and expires_at < now() returning author_id, title`)) {
    await note(c.db, r.author_id, { kind: 'market', text: `„${r.title}“ ist abgelaufen. Du kannst den Eintrag verlängern.`, url: '/markt' });
    ring(c, r.author_id);
  }
  return c.db.run(`delete from listings where status in ('ended', 'rejected') and updated_at < now() - interval '90 days'`);
}
