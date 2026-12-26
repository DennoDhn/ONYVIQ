import { appendFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Id } from '../../src/domain/types';
import { sanitizePrefs } from '../../src/domain/prefs';
import { audit } from './audit';
import { confirmPassword } from './account';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { conflict } from './errors';
import { templates } from './mailTemplates';
import { mailMac } from './outbox';
import { listConversations } from './direct';
import type { Me } from './session';

/** Everything stored about the person, in one readable file. Texts written by others are not included. */
export async function exportData(c: Ctx, me: Me) {
  const q = c.db;
  const iso = (t: number | null) => (t ? new Date(t).toISOString() : null);
  const [profile, sessions, messages, reactions, rooms, favorites, saved, blocks, mutes, reports, sanctions, grants, proposals, passkeys, notices, thanks, reminders, games, signal, follows, clearances, areas, proofs, requests, decisions, region, tickets, wishes, votes, newsletter, consents, mails, correspondence, start, progress, awards, dashboard, hints, traffic, trafficVotes, listings, guests] = await Promise.all([
    q.one('select * from profiles where user_id = $1', [me.id]),
    q.rows('select device, created_at, seen_at, expires_at from sessions where user_id = $1', [me.id]),
    q.rows('select channel_id, text, alias_id is not null as unter_pseudonym, created_at, edited_at, deleted from messages where author_id = $1 order by created_at', [me.id]),
    q.rows('select message_id, kind from reactions where user_id = $1', [me.id]),
    q.rows('select room_id, joined_at, notify, consented_at from room_members where user_id = $1', [me.id]),
    q.rows('select room_id from room_favorites where user_id = $1', [me.id]),
    q.rows('select message_id, saved_at from saved_messages where user_id = $1', [me.id]),
    q.rows('select p.nick, b.created_at from blocks b join profiles p on p.user_id = b.target_id where b.user_id = $1', [me.id]),
    q.rows('select p.nick from mutes b join profiles p on p.user_id = b.target_id where b.user_id = $1', [me.id]),
    q.rows('select category, note, created_at, status from cases where reporter_id = $1', [me.id]),
    q.rows('select s.kind, s.reason, s.created_at, s.expires_at, s.revoked_at, a.text as appeal, a.answer from sanctions s left join appeals a on a.sanction_id = s.id where s.user_id = $1', [me.id]),
    q.rows('select role, scope_kind, scope_id, granted_at, revoked_at from role_grants where user_id = $1', [me.id]),
    q.rows('select name, description, topic_id, kind, status, answer, created_at from room_proposals where user_id = $1', [me.id]),
    q.rows('select label, synced, created_at, used_at from passkeys where user_id = $1', [me.id]),
    q.rows('select n.kind, n.text, p.nick as von, n.created_at, n.seen_at from notices n left join profiles p on p.user_id = n.actor_id where n.user_id = $1 order by n.id', [me.id]),
    q.rows(`select kind, day::text as tag, reason from reputation_events where user_id = $1 order by day`, [me.id]),
    q.rows('select e.title, e.starts_at from event_reminders r join community_events e on e.id = r.event_id where r.user_id = $1', [me.id]),
    q.rows('select game, status, winner_id = $1 as gewonnen, created_at from game_matches where $1 in (player_a, player_b)', [me.id]),
    q.rows('select kind, status, title, body, created_at from signal_items where author_id = $1', [me.id]),
    q.rows('select t.name, f.created_at from topic_follows f join topics t on t.id = f.topic_id where f.user_id = $1 order by t.name', [me.id]),
    q.rows('select r.name as raum, a.via, a.created_at, a.expires_at, a.revoked_at from room_access a join rooms r on r.id = a.room_id where a.user_id = $1 order by a.created_at', [me.id]),
    q.rows('select a.name as bereich, m.status, m.since as since_at, m.expires_at, m.use_alias, m.no_requests, al.name as pseudonym from area_members m join areas a on a.id = m.area_id left join area_aliases al on al.area_id = m.area_id and al.user_id = m.user_id where m.user_id = $1', [me.id]),
    q.rows('select kind, provider, reference, created_at, valid_until as valid_until_at, revoked_at from trust_proofs where user_id = $1 order by created_at', [me.id]),
    q.rows('select kind, target, note, status, created_at, decided_at from access_requests where user_id = $1 order by created_at', [me.id]),
    q.rows('select kind, target, outcome, reason, created_at, valid_until as valid_until_at, complaint, complaint_status, complaint_answer from access_decisions where user_id = $1 order by created_at', [me.id]),
    q.one('select country, region, postcode, city, district, updated_at from user_regions where user_id = $1', [me.id]),
    q.rows(`select t.number, t.category, t.status, t.subject, t.created_at, t.closed_at, (select json_agg(json_build_object('art', e.kind, 'text', e.body, 'am', e.created_at) order by e.id) from ticket_entries e where e.ticket_id = t.id and e.kind in ('question', 'answer')) as verlauf from tickets t where t.user_id = $1 order by t.number`, [me.id]),
    q.rows('select kind, title, body, status, answer, created_at from wishes where user_id = $1 order by created_at', [me.id]),
    q.rows('select w.title, v.created_at from wish_votes v join wishes w on w.id = v.wish_id where v.user_id = $1', [me.id]),
    q.one('select email, topics, status, requested_at, confirmed_at, ended_at from newsletter_subscribers where user_id = $1', [me.id]),
    q.rows('select event, topics, wording, source, at as eingegangen_at from newsletter_consents where mac = $1 order by id', [mailMac(c, me.row.email)]),
    q.rows('select kind, status, created_at, sent_at from mail_outbox where user_id = $1 order by created_at', [me.id]),
    // What was written from the confirmed address of this account. Answers of the team belong to it.
    me.row.email_verified_at ? q.rows('select t.mailbox, m.direction, m.subject, m.body, m.created_at from mail_messages m join mail_threads t on t.id = m.thread_id where lower(t.contact) = $1 order by m.created_at', [me.row.email_key]) : Promise.resolve([]),
    q.one('select step, started_at, finished_at, skipped_at from onboarding where user_id = $1', [me.id]),
    q.one('select days as tage, month_days as tage_im_monat, last_day::text as letzter_tag from user_progress where user_id = $1', [me.id]),
    q.rows('select a.name, u.granted_at, u.reason from user_awards u join awards a on a.id = u.award_id where u.user_id = $1 order by u.granted_at', [me.id]),
    q.one('select layout, updated_at from user_dashboards where user_id = $1', [me.id]),
    q.rows('select r.name as raum, s.rule as regel, s.detail, s.step as stufe, s.status, s.created_at from mod_signals s join rooms r on r.id = s.room_id where s.user_id = $1 order by s.id', [me.id]),
    q.rows('select kind, region, place, details, status, created_at, expires_at from traffic_reports where author_id = $1 order by created_at', [me.id]),
    q.rows('select t.place, v.still as gilt_noch, v.at as abgegeben_at from traffic_votes v join traffic_reports t on t.id = v.report_id where v.user_id = $1', [me.id]),
    q.rows('select kind, category, title, body, price, region, city, provider, link, status, reason, created_at, expires_at from listings where author_id = $1 order by created_at', [me.id]),
    q.rows('select e.title, e.starts_at, g.state from event_guests g join community_events e on e.id = g.event_id where g.user_id = $1', [me.id]),
  ]);
  const conversations = await listConversations(q, me.id);
  const nicks = await c.people.load(conversations.map((x) => x.peerId));
  const times = (rows: Record<string, unknown>[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k.endsWith('_at') ? iso(v as number | null) : v])));
  return {
    hinweis: 'Alle zu deinem Konto gespeicherten Daten. Passwort und Sicherheitscodes sind nur als Prüfwert gespeichert und nicht enthalten.',
    erstellt: new Date().toISOString(),
    konto: { email: me.row.email, bestaetigt: iso(me.row.email_verified_at), registriert: iso(me.row.created_at), volljaehrigkeitBestaetigt: iso(me.row.adult_confirmed_at), nutzungsbedingungen: { version: me.row.terms_version, zugestimmt: iso(me.row.terms_accepted_at) }, zweiFaktor: !!me.row.totp_enabled_at, vorregistriert: iso(me.row.preregistered_at), zugangSeit: iso(me.row.released_at), gruendungskampagne: me.row.founding ?? null, gruendungsauszeichnung: iso(me.row.founding_granted_at) },
    profil: { nickname: profile!.nick, status: profile!.presence, interessen: profile!.interests, ueberMich: profile!.bio, rank: profile!.rank, titel: profile!.title, level: profile!.level, darstellung: profile!.look, ruhemodus: profile!.quiet, einstellungen: sanitizePrefs(profile!.prefs) },
    anmeldungen: times(sessions),
    nachrichten: times(messages),
    reaktionen: reactions,
    raeume: { mitglied: times(rooms), favoriten: favorites.map((f) => f.room_id) },
    gespraeche: conversations.map((x) => ({ mit: nicks.get(x.peerId)?.nick, status: x.state, seit: iso(x.createdAt) })),
    gespeichert: times(saved),
    blockiert: times(blocks),
    stummgeschaltet: mutes.map((m) => m.nick),
    meldungen: times(reports),
    massnahmen: times(sanctions),
    rollen: times(grants),
    raumvorschlaege: times(proposals),
    passkeys: times(passkeys),
    mitteilungen: times(notices),
    anerkennung: thanks,
    erinnerungen: reminders.map((r) => ({ termin: r.title, beginn: iso(r.starts_at) })),
    spiele: times(games),
    signalBeitraege: times(signal),
    gemerkteThemen: times(follows),
    zugaenge: { nachweise: times(proofs), raumfreigaben: times(clearances), geschuetzteBereiche: times(areas), antraege: times(requests), entscheidungen: times(decisions) },
    region: region ? times([region])[0] : null,
    anfragen: times(tickets),
    wuensche: { eigene: times(wishes), stimmen: times(votes) },
    newsletter: { anmeldung: newsletter ? times([newsletter])[0] : null, einwilligungen: times(consents) },
    kontomails: times(mails),
    schriftverkehr: times(correspondence),
    ersteSchritte: start ? times([start])[0] : null,
    fortschritt: { beteiligung: progress ?? null, auszeichnungen: times(awards) },
    meinOnyviq: dashboard ? times([dashboard])[0] : null,
    hinweiseVonModbot: times(hints),
    verkehr: { meldungen: times(traffic), stimmen: times(trafficVotes) },
    markt: times(listings),
    veranstaltungen: guests.map((r) => ({ termin: r.title, beginn: iso(r.starts_at), antwort: r.state })),
  };
}

export async function requestDeletion(c: Ctx, me: Me, password: string) {
  await confirmPassword(c, me, password);
  await c.db.tx(async (q) => {
    await q.run('select pg_advisory_xact_lock(727101)');
    const others = await q.one(`select count(*) filter (where user_id = $1) as mine, count(*) as n from role_grants where role = 'owner' and revoked_at is null`, [me.id]);
    if (others!.mine > 0 && others!.n <= 1) throw conflict('Du bist die letzte Owner-Person. Übergib die Rolle, bevor du dein Konto löschst.');
    await q.run(`update users set status = 'deletion_pending', deletion_at = now() + make_interval(days => $2) where id = $1`, [me.id, c.cfg.DELETION_GRACE_DAYS]);
    await q.run('delete from sessions where user_id = $1', [me.id]);
  });
  c.hub.closeWhere((x) => x.userId === me.id);
  const day = Date.now() + c.cfg.DELETION_GRACE_DAYS * 86_400_000;
  await c.mail.post({ key: `deletion:${me.id}:${Date.now()}`, kind: 'deletion-planned', to: me.row.email, userId: me.id, content: templates.deletionPlanned(day, c.cfg.APP_ORIGIN) });
}

export const cancelDeletion = (c: Ctx, me: Me) => c.db.run(`update users set status = 'active', deletion_at = null where id = $1 and status = 'deletion_pending'`, [me.id]);

/** Removes a person for good. What stays: an empty shell for references and the moderation record. */
export async function eraseUser(c: Pick<Ctx, 'db' | 'keys' | 'cfg'> & { mail?: Ctx['mail'] }, userId: Id): Promise<{ channels: Id[]; done: boolean }> {
  const files: Id[] = [];
  const channels = await c.db.tx(async (q) => {
    const u = await q.one(`select * from users where id = $1 and status <> 'deleted' for update`, [userId]);
    if (!u) return null;
    if (await q.one(`select 1 from sanctions where user_id = $1 and kind = 'suspend' and revoked_at is null`, [userId])) {
      // Otherwise deleting the account would lift the suspension.
      await q.run(`insert into barred_identities (email_mac, expires_at) values ($1, now() + interval '1 year') on conflict (email_mac) do update set expires_at = excluded.expires_at`, [c.keys.pseudonym('email', u.email_key)]);
    }
    files.push(...(await q.rows('select id from media where owner_id = $1', [userId])).map((r) => r.id));
    const touched = (await q.rows('select distinct channel_id from messages where author_id = $1 order by channel_id', [userId])).map((r) => r.channel_id as Id);
    for (const ch of touched) await blankAll(q, ch, userId);
    await q.run('update messages set mentions = array_remove(mentions, $1) where mentions @> array[$1::uuid]', [userId]);
    for (const t of ['reactions', 'saved_messages', 'room_favorites', 'room_members', 'sessions', 'email_tokens', 'push_subscriptions', 'mutes', 'blocks', 'room_proposals', 'passkeys', 'notices', 'reputation_events', 'event_reminders', 'topic_follows', 'room_access', 'area_members', 'trust_proofs', 'access_requests', 'access_decisions', 'user_regions', 'onboarding', 'newsletter_subscribers', 'wish_votes', 'tickets', 'mail_outbox', 'user_progress', 'user_awards', 'user_dashboards', 'mod_signals', 'traffic_votes', 'event_guests']) await q.run(`delete from ${t} where user_id = $1`, [userId]);
    // The empty shell keeps answers to old posts readable without leading back to anybody.
    await q.run(`update area_aliases set user_id = null, name = 'Weg-' || left(id::text, 8), name_key = 'weg-' || id where user_id = $1`, [userId]);
    await q.run('delete from mutes where target_id = $1', [userId]);
    await q.run('delete from blocks where target_id = $1', [userId]);
    await q.run(`update conversations set state = 'ended', note = case when requested_by = $1 then null else note end where user_a = $1 or user_b = $1`, [userId]);
    // What this person told others goes as well: thanks they gave, notices that name them, games.
    await q.run(`delete from reputation_events where kind = 'helpful-thanks' and source = $1::text`, [userId]);
    await q.run('delete from notices where actor_id = $1', [userId]);
    await q.run('delete from game_matches where player_a = $1 or player_b = $1', [userId]);
    await q.run('update community_events set host_id = null where host_id = $1', [userId]);
    await q.run('update community_events set created_by = null where created_by = $1', [userId]);
    await q.run('delete from traffic_reports where author_id = $1', [userId]);
    await q.run('delete from listings where author_id = $1', [userId]);
    await q.run('update role_grants set revoked_at = now() where user_id = $1 and revoked_at is null', [userId]);
    await q.run('update rooms set host_id = null where host_id = $1', [userId]);
    await q.run('update media set removed_at = now() where owner_id = $1', [userId]);
    // Wishes others voted for stay without a name; the rest goes.
    await q.run(`delete from wishes w where user_id = $1 and (status in ('new', 'declined') or not exists (select 1 from wish_votes v where v.wish_id = w.id))`, [userId]);
    await q.run('update wishes set user_id = null where user_id = $1', [userId]);
    await q.run('delete from active_days where who = $1', [c.keys.pseudonym('active', userId)]);
    await q.run('delete from mail_drafts where author_id = $1', [userId]);
    await q.run('update export_tokens set revoked_at = coalesce(revoked_at, now()) where created_by = $1', [userId]);
    // Last mail to this address. It leaves the queue encrypted and without a link to the account.
    if (u.email) await c.mail?.add(q, { key: `deleted:${userId}`, kind: 'deletion-done', to: u.email, content: templates.deletionDone() });
    const anon = `Gelöscht-${userId.slice(0, 8)}`;
    await q.run(`update profiles set nick = $2, nick_key = $2, presence = 'invisible', interests = '{}', title = null, rank = 'member', titles = '{}', bio = '', prefs = '{}', look = '{}', level = 1, quiet = null where user_id = $1`, [userId, anon]);
    await q.run(
      `update users set status = 'deleted', email = null, email_key = null, email_verified_at = null, password_hash = null, adult_confirmed_at = null, terms_version = null, terms_accepted_at = null,
         role_checked_at = null, role_checked_by = null, totp_secret = null, totp_enabled_at = null, totp_last_step = null, recovery_hashes = '{}', deletion_at = null, waiting_since = null, preregistered_at = null, released_at = null, founding = null, founding_granted_at = null, start_mailed_at = null where id = $1`,
      [userId],
    );
    await audit(q, null, { permission: 'account.delete.own', action: 'account.erased', objectType: 'account', objectId: userId });
    return touched;
  });
  if (!channels) return { channels: [], done: false };
  void c.mail?.kick();
  if (c.cfg.MEDIA_DIR) for (const f of files) await rm(join(c.cfg.MEDIA_DIR, f), { force: true });
  // Kept outside the database: after restoring an older backup these deletions are applied again.
  if (c.cfg.ERASURE_LOG) await appendFile(c.cfg.ERASURE_LOG, `${userId} ${new Date().toISOString()}\n`, { mode: 0o600 });
  return { channels, done: true };
}

async function blankAll(q: Q, channelId: Id, userId: Id) {
  const { last_rev } = (await q.one('select last_rev from channels where id = $1 for update', [channelId]))!;
  const n = await q.run(
    `with t as (select id, row_number() over (order by seq) as n from messages where channel_id = $1 and author_id = $2 and deleted is null)
     update messages m set text = '', media_id = null, mentions = '{}', client_id = null, deleted = 'author', rev = $3 + t.n from t where t.id = m.id`,
    [channelId, userId, last_rev],
  );
  await q.run('update messages set client_id = null where channel_id = $1 and author_id = $2 and client_id is not null', [channelId, userId]);
  await q.run('update channels set last_rev = last_rev + $2 where id = $1', [channelId, n]);
  await q.run('delete from reactions r using messages m where m.id = r.message_id and m.channel_id = $1 and m.author_id = $2', [channelId, userId]);
  await q.run('delete from saved_messages s using messages m where m.id = s.message_id and m.channel_id = $1 and m.author_id = $2', [channelId, userId]);
}

export async function reapplyErasures(c: Pick<Ctx, 'db' | 'keys' | 'cfg'>): Promise<number> {
  const text = c.cfg.ERASURE_LOG ? await readFile(c.cfg.ERASURE_LOG, 'utf8').catch(() => '') : '';
  let n = 0;
  for (const id of new Set(text.split('\n').map((l) => l.split(' ')[0]!).filter((x) => /^[0-9a-f-]{36}$/.test(x)))) if ((await eraseUser({ ...c, cfg: { ...c.cfg, ERASURE_LOG: '' } }, id)).done) n++;
  return n;
}
