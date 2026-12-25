import type { AreaAdmin, AreaView, HelpOffer } from '../../src/domain/areas';
import { nickKey, validateNick } from '../../src/domain/text';
import type { Id, PublicProfile, Requirement } from '../../src/domain/types';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { isUniqueViolation, type Q, type Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import type { Me } from './session';
import { throttle } from './throttle';
import { accessChanged, endAreaMembership } from './trust';

/**
 * Protected areas, for now the Safe Zone for women. Off unless the configuration allows it, the
 * operator has written down the admission procedure and the release, and people are assigned to
 * look after it. Without that the area does not exist for anybody outside the administration.
 */

/* -------------------------------------------------------------- pseudonyms */

/** Prefix keeps pseudonyms apart from accounts everywhere, also in the apps. */
export const aliasId = (id: string) => `a:${id}`;

export async function aliasViews(q: Q, ids: Id[]): Promise<PublicProfile[]> {
  if (!ids.length) return [];
  return (await q.rows('select id, name, hue from area_aliases where id = any($1)', [ids.map((i) => i.slice(2))])).map((r) => ({ id: aliasId(r.id), nick: r.name, presence: 'offline', interests: [], interestsVisible: false, hue: r.hue, alias: true }));
}

/* ----------------------------------------------------------- for the person */

async function missingFor(c: Ctx, me: Me, requires: Requirement[]): Promise<Requirement[]> {
  if (!requires.length) return [];
  const have = new Set<string>((await c.db.rows('select kind from trust_proofs where user_id = $1 and revoked_at is null and valid_until > now() and provider = any($2)', [me.id, me.view.providers])).map((r) => r.kind));
  if (me.row.email_verified_at) have.add('email');
  return requires.filter((r) => !have.has(r));
}

export async function list(c: Ctx, me: Me): Promise<AreaView[]> {
  if (!me.view.areas) return [];
  const rows = await c.db.rows(
    `select a.*, m.status as mine, m.expires_at, m.use_alias, m.no_requests, m.confirmed_at, al.name as alias,
        (select t.id from topics t where t.area_id = a.id and t.parent_id is null limit 1) as topic,
        exists (select 1 from access_requests r where r.user_id = $1 and r.kind = 'area' and r.target = a.id and r.status = 'open') as pending,
        (select d.outcome from access_decisions d where d.user_id = $1 and d.kind = 'area' and d.target = a.id and d.created_at > now() - interval '30 days' order by d.created_at desc limit 1) as last
      from areas a left join area_members m on m.area_id = a.id and m.user_id = $1 left join area_aliases al on al.area_id = a.id and al.user_id = $1 where a.status = 'open'`,
    [me.id],
  );
  return Promise.all(
    rows.map(async (r): Promise<AreaView> => {
      const member = r.mine === 'active' && (!r.expires_at || r.expires_at > Date.now());
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        admission: r.admission,
        requires: r.requires,
        missing: await missingFor(c, me, r.requires),
        state: member ? 'member' : r.mine === 'excluded' ? 'excluded' : r.pending ? 'pending' : r.last === 'rejected' ? 'rejected' : 'none',
        ...(member ? { topicId: r.topic ?? undefined, until: r.expires_at ?? undefined, settings: { alias: r.alias ?? undefined, useAlias: r.use_alias, noRequests: r.no_requests, confirmed: !!r.confirmed_at } } : {}),
      };
    }),
  );
}

async function openArea(c: Ctx, me: Me, id: Id): Promise<Row> {
  const a = me.view.areas ? await c.db.one(`select * from areas where id = $1 and status = 'open'`, [id]) : undefined;
  if (!a) throw notFound('Diesen Bereich gibt es nicht.');
  return a;
}
const membership = (q: Q, id: Id, userId: Id) => q.one(`select * from area_members where area_id = $1 and user_id = $2 and status = 'active' and (expires_at is null or expires_at > now())`, [id, userId]);

export async function apply(c: Ctx, me: Me, id: Id, text: string) {
  const a = await openArea(c, me, id);
  const m = await c.db.one('select status, expires_at from area_members where area_id = $1 and user_id = $2', [id, me.id]);
  if (m?.status === 'excluded') throw forbidden('Du bist von diesem Bereich ausgeschlossen. Dagegen kannst du Beschwerde einlegen.', 'excluded');
  if (m && (!m.expires_at || m.expires_at > Date.now() + 21 * 86_400_000)) throw conflict('Du gehörst schon dazu.');
  if ((await missingFor(c, me, a.requires)).length) throw forbidden('Dafür fehlt dir noch ein Nachweis.', 'proof_missing');
  await throttle(c.db, `access:${me.id}`, 20, 86_400, 'Für heute hast du genug Anfragen gestellt.');
  if (await c.db.one(`select 1 from access_decisions where user_id = $1 and kind = 'area' and target = $2 and outcome = 'rejected' and complaint_status is distinct from 'overturned' and created_at > now() - interval '30 days'`, [me.id, id])) throw forbidden('Über deinen letzten Antrag wurde gerade erst entschieden. Ein neuer ist nach 30 Tagen möglich.', 'recently_decided');
  try {
    await c.db.run(`insert into access_requests (user_id, kind, target, note) values ($1, 'area', $2, $3)`, [me.id, id, text]);
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Dein Antrag wird schon geprüft.');
    throw e;
  }
  c.hub.toAll({ t: 'case' }, (x) => x.team);
}

export interface AreaSettings {
  alias?: string;
  useAlias?: boolean;
  noRequests?: boolean;
  confirm?: true;
}

export async function settings(c: Ctx, me: Me, id: Id, s: AreaSettings) {
  await openArea(c, me, id);
  const m = await membership(c.db, id, me.id);
  if (!m) throw notFound('Diesen Bereich gibt es nicht.');
  await c.db.tx(async (q) => {
    if (s.alias !== undefined) {
      const issue = validateNick(s.alias);
      if (issue) throw invalid(issue);
      const key = nickKey(s.alias);
      // A pseudonym that looks like somebody's name, the own one included, would protect nobody.
      if (await q.one('select 1 from profiles where nick_key = $1', [key])) throw conflict('Dieser Name gehört schon zu einem Profil. Wähle einen anderen.');
      const cur = await q.one('select id, name, changed_at from area_aliases where area_id = $1 and user_id = $2', [id, me.id]);
      if (cur && cur.name !== s.alias && cur.changed_at > Date.now() - 14 * 86_400_000) throw forbidden('Dein Pseudonym lässt sich alle 14 Tage ändern.', 'too_soon');
      try {
        await q.run(
          `insert into area_aliases (area_id, user_id, name, name_key, hue) values ($1, $2, $3, $4, floor(random() * 360)) on conflict (area_id, user_id) do update set name = excluded.name, name_key = excluded.name_key, changed_at = now() where area_aliases.name <> excluded.name`,
          [id, me.id, s.alias.trim(), key],
        );
      } catch (e) {
        if (isUniqueViolation(e)) throw conflict('Dieses Pseudonym ist schon vergeben.');
        throw e;
      }
    }
    const on = s.useAlias ?? m.use_alias;
    if (on && !(await q.one('select 1 from area_aliases where area_id = $1 and user_id = $2', [id, me.id]))) throw invalid('Wähle zuerst ein Pseudonym.');
    await q.run('update area_members set use_alias = $3, no_requests = coalesce($4, no_requests), confirmed_at = case when $5 then coalesce(confirmed_at, now()) else confirmed_at end where area_id = $1 and user_id = $2', [id, me.id, on, s.noRequests ?? null, !!s.confirm]);
  });
  c.hub.toUser(me.id, { t: 'me' });
}

/** Going is always possible, at once and without a reason. Coming back takes a new application. */
export async function leave(c: Ctx, me: Me, id: Id) {
  await c.db.tx((q) => endAreaMembership(q, id, me.id, false));
  accessChanged(c, me.id);
}

/** Whether this person has closed the door for new contacts because of an area. Nobody learns the reason. */
export const refusesContacts = async (c: Ctx, userId: Id) => c.modules.on('safe-zone') && !!(await c.db.one(`select 1 from area_members m join areas a on a.id = m.area_id and a.status = 'open' where m.user_id = $1 and m.status = 'active' and m.no_requests and (m.expires_at is null or m.expires_at > now())`, [userId]));

export const help = async (c: Ctx): Promise<HelpOffer[]> => (await c.db.rows('select id, name, text, phone, url from help_offers order by position, name')) as unknown as HelpOffer[];

export async function saveHelp(c: Ctx, me: Me, items: Omit<HelpOffer, 'id'>[]) {
  const entry = { permission: 'structure.manage' as const, action: 'help.update', objectType: 'help', objectId: '*', diff: [{ field: 'offers', after: items.map((i) => i.name).join(', ') }] };
  await requirePermission(c.db, me, 'structure.manage', entry);
  await c.db.tx(async (q) => {
    await q.run('delete from help_offers');
    for (const [i, o] of items.entries()) await q.run('insert into help_offers (id, name, text, phone, url, position) values ($1, $2, $3, $4, $5, $6)', [`h-${i + 1}`, o.name, o.text, o.phone, o.url, i]);
    await audit(q, me, entry);
  });
}

export const loadAreas = async (c: Ctx) => void (c.areasOpen = !!(await c.db.one(`select 1 from areas where status = 'open' limit 1`)));

/* -------------------------------------------------------- administration */

async function checks(c: Ctx, a: Row, mods: Row[]) {
  // One owner alone holds both rights, but may not judge the own decision: it takes two different people.
  const deciders = (await c.db.one(
    `select count(*) filter (where review) as review, count(*) filter (where appeal) as appeal, count(*) as people from (
       select g.user_id, bool_or(g.role = 'owner' or g.role = 'trustreviewer' and (g.scope_kind = 'global' or g.scope_kind = 'area' and g.scope_id = $1)) as review, bool_or(g.role in ('owner', 'administrator')) as appeal
       from role_grants g join users u on u.id = g.user_id and u.status = 'active' and u.role_checked_at is not null where g.revoked_at is null group by g.user_id) d where review or appeal`,
    [a.id],
  ))!;
  const people = new Set(mods.map((m) => m.user_id));
  const unprovable = (a.requires as Requirement[]).filter((k) => (k === 'email' ? !c.mail.enabled : !(c.modules.on('trust') && c.proofs.for(k))));
  return [
    { label: 'Modul in der Serverkonfiguration freigegeben und eingeschaltet', ok: c.modules.on('safe-zone') },
    { label: 'Aufnahmeverfahren beschrieben (mindestens 80 Zeichen)', ok: a.admission.length >= 80 },
    { label: 'Organisatorische, technische und rechtliche Freigabe vermerkt', ok: a.release_note.length >= 20 },
    { label: 'Mindestens zwei eigens zugewiesene Moderatorinnen, eine davon in der Senior-Moderation', ok: people.size >= 2 && mods.some((m) => m.role === 'senior-moderator') },
    { label: 'Eine Person entscheidet über Anträge, eine andere über Beschwerden', ok: deciders.review >= 1 && deciders.appeal >= 1 && deciders.people >= 2 },
    { label: 'Für alle verlangten Nachweise gibt es ein Verfahren', ok: !unprovable.length },
    { label: 'Hilfsangebote hinterlegt', ok: !!(await c.db.one(`select 1 from help_offers where phone <> '' limit 1`)) },
  ];
}
const moderators = (c: Ctx, id: Id) => c.db.rows(`select g.id, g.user_id, g.role from role_grants g join users u on u.id = g.user_id and u.status = 'active' and u.role_checked_at is not null where g.revoked_at is null and g.scope_kind = 'area' and g.scope_id = $1 and g.role in ('moderator', 'senior-moderator') order by g.granted_at`, [id]);

export async function manage(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'area.manage', { action: 'area.list', objectType: 'area', objectId: '*' });
  const areas = await c.db.rows(
    `select a.*, (select count(*) from area_members m where m.area_id = a.id and m.status = 'active') as members, (select count(*) from access_requests r where r.kind = 'area' and r.target = a.id and r.status = 'open') as waiting from areas a order by a.name`,
  );
  const out: AreaAdmin[] = [];
  const people: Id[] = [];
  for (const a of areas) {
    const mods = await moderators(c, a.id);
    people.push(...mods.map((m) => m.user_id));
    out.push({ id: a.id, name: a.name, description: a.description, admission: a.admission, requires: a.requires, memberDays: a.member_days, releaseNote: a.release_note, open: a.status === 'open', members: a.members, waiting: a.waiting, moderators: mods.map((m) => ({ userId: m.user_id, role: m.role, grantId: m.id })), checks: await checks(c, a, mods) });
  }
  return { areas: out, help: await help(c), people: await c.people.views(people) };
}

export interface AreaPatch {
  name?: string;
  description?: string;
  admission?: string;
  requires?: Requirement[];
  memberDays?: number;
  releaseNote?: string;
}

export async function configure(c: Ctx, me: Me, id: Id, p: AreaPatch, reason: string) {
  const entry = { permission: 'area.manage' as const, action: 'area.update', objectType: 'area', objectId: id, reason, diff: Object.keys(p).map((field) => ({ field })) };
  await requirePermission(c.db, me, 'area.manage', entry);
  await c.db.tx(async (q) => {
    const n = await q.run('update areas set name = coalesce($2, name), description = coalesce($3, description), admission = coalesce($4, admission), requires = coalesce($5, requires), member_days = coalesce($6, member_days), release_note = coalesce($7, release_note), updated_at = now() where id = $1', [id, p.name ?? null, p.description ?? null, p.admission ?? null, p.requires ?? null, p.memberDays ?? null, p.releaseNote ?? null]);
    if (!n) throw notFound('Diesen Bereich gibt es nicht.');
    await audit(q, me, entry);
  });
  // Changed conditions apply to everybody inside as well.
  if (p.requires) {
    c.hub.recheck();
    await tellMembers(c);
  }
  c.hub.toAll({ t: 'config' });
}

/** Members whose app is open elsewhere forget at once what they had loaded, not with everybody else a few seconds later. */
export async function tellMembers(c: Ctx) {
  for (const r of await c.db.rows(`select distinct user_id from area_members where status = 'active'`)) c.hub.toUser(r.user_id, { t: 'me' });
}

export async function setOpen(c: Ctx, me: Me, id: Id, open: boolean, reason: string) {
  const entry = { permission: 'area.manage' as const, action: open ? 'area.open' : 'area.close', objectType: 'area', objectId: id, reason };
  await requirePermission(c.db, me, 'area.manage', entry);
  const a = await c.db.one('select * from areas where id = $1', [id]);
  if (!a) throw notFound('Diesen Bereich gibt es nicht.');
  if (open) {
    const missing = (await checks(c, a, await moderators(c, id))).filter((x) => !x.ok);
    if (missing.length) throw conflict(`Der Bereich bleibt geschlossen. Es fehlt: ${missing.map((m) => m.label).join('; ')}.`);
  }
  await c.db.tx(async (q) => {
    await q.run('update areas set status = $2, updated_at = now() where id = $1', [id, open ? 'open' : 'closed']);
    await audit(q, me, entry);
  });
  await loadAreas(c);
  c.hub.recheck();
  await tellMembers(c);
  c.hub.toAll({ t: 'config' });
}
