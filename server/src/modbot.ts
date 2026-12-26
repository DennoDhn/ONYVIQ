import { ALWAYS_ON, COMMANDS } from '../../src/domain/commands';
import { KNOWLEDGE, KNOWLEDGE_AREAS } from '../../src/domain/knowledge';
import { DEFAULT_MODBOT, RULES, RULE_IDS, check, hintText, hostsOf, keyOf, stepFor, type ModbotSettings, type RuleId, type Seen, type Step } from '../../src/domain/modRules';
import type { Id, Message } from '../../src/domain/types';
import { isOpen, roomScope } from './access';
import { audit, requirePermission } from './audit';
import type { Channel } from './chat';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { conflict, notFound } from './errors';
import { clean, cleanLine } from './mailText';
import { may, type Me } from './session';
import { berlinDay, count } from './stats';

/**
 * ModBOT on the server: which rules apply where, what they noticed in open rooms, and the articles of
 * the team. It looks at messages in open rooms only, once, while they pass through. It never sees private
 * conversations or protected rooms, keeps no copy of a text, writes no profile and decides nothing:
 * its last step is always a person.
 */

interface RoomRule {
  active: boolean;
  hints: boolean;
  off: string[];
}
interface Person {
  seen: Seen[];
  hits: number[];
  /** Last hint, so that several rules do not all speak at once. */
  told: number;
}

export class Modbot {
  settings: ModbotSettings = DEFAULT_MODBOT;
  rooms = new Map<Id, RoomRule>();
  private people = new Map<Id, Person>();
  private heat = new Map<Id, { at: number; user: Id }[]>();

  async load(q: Q) {
    const s = (await q.one(`select value from settings where key = 'modbot'`))?.value as Partial<ModbotSettings> | undefined;
    this.settings = { ...DEFAULT_MODBOT, ...s, rules: { ...DEFAULT_MODBOT.rules, ...s?.rules } };
    this.rooms = new Map((await q.rows('select * from room_modbot')).map((r) => [r.room_id as Id, { active: r.active, hints: r.hints, off: r.commands_off }]));
  }

  /** In memory only and without waiting for anything: this runs for every message in an open room. */
  look(roomId: Id, userId: Id, m: Message): { rule: RuleId; step: Step; detail: string } | null {
    const s = this.settings;
    const room = this.rooms.get(roomId);
    if (!s.active || room?.active === false || room?.hints === false) return null;
    const now = Date.now();
    const p = this.people.get(userId) ?? { seen: [], hits: [], told: 0 };
    const hits = check(m.text, { now, before: p.seen, addressed: !!m.replyTo || m.mentions.length > 0, settings: s });
    const keep = Math.max(s.repeatMinutes * 60_000, s.floodSeconds * 1000);
    p.seen = [...p.seen.filter((x) => now - x.at < keep), { at: now, key: keyOf(m.text), hosts: hostsOf(m.text) }].slice(-30);
    p.hits = p.hits.filter((t) => now - t < s.windowMinutes * 60_000);
    this.people.delete(userId);
    this.people.set(userId, p);
    if (this.people.size > 3000) this.people.delete(this.people.keys().next().value!);
    const first = hits[0];
    if (!first) return null;
    // Within half a minute the same trouble is one hit, except for what people have to see at once.
    if (first.rule !== 'threat' && now - p.told < 30_000) return null;
    p.told = now;
    p.hits.push(now);
    return { rule: first.rule, detail: first.detail, step: stepFor(first.rule, p.hits.length, s) };
  }

  /** Several people, several hurtful messages, a short time: somebody should have a look at the room. */
  heated(roomId: Id, userId: Id): number {
    if (!this.settings.rules.heated) return 0;
    const now = Date.now();
    const list = [...(this.heat.get(roomId) ?? []).filter((x) => now - x.at < 10 * 60_000), { at: now, user: userId }];
    const full = list.length >= 3 && new Set(list.map((x) => x.user)).size >= 2;
    if (full) this.heat.delete(roomId);
    else this.heat.set(roomId, list);
    if (this.heat.size > 500) this.heat.delete(this.heat.keys().next().value!);
    return full ? list.length : 0;
  }
}

export async function onMessage(c: Ctx, m: Message, ch: Channel, authorId: Id) {
  if (!ch.room || !isOpen(ch.room) || m.kind !== 'user' || !c.modules.on('modbot')) return;
  const hit = c.modbot.look(ch.id, authorId, m);
  if (!hit) return;
  await signal(c, { room: ch.id, user: authorId, message: m.id, ...hit });
  count(c, 'modbot.hint', hit.rule);
  c.hub.toUser(authorId, { t: 'modbot', c: ch.id, message: m.id, rule: hit.rule, step: hit.step, text: hintText(hit.rule, hit.step) });
  if (hit.rule === 'insult' || hit.rule === 'threat') {
    const n = c.modbot.heated(ch.id, authorId);
    if (n) await signal(c, { room: ch.id, user: authorId, message: m.id, rule: 'heated', step: 4, detail: `${n} verletzende Nachrichten von mehreren Personen in 10 Minuten` });
  }
}

async function signal(c: Ctx, s: { room: Id; user: Id; message: Id; rule: RuleId; step: Step; detail: string }) {
  await c.db.run('insert into mod_signals (room_id, rule, user_id, message_id, step, detail, status) values ($1, $2, $3, $4, $5, $6, $7)', [s.room, s.rule, s.user, s.message, s.step, s.detail, s.step === 4 ? 'open' : 'told']);
  if (s.step === 4) c.hub.toAll({ t: 'case' }, (x) => x.team);
}

/* ---------------------------------------------------------------- members */

/** What the assistant needs to know once: what is on, and which articles the team changed. */
export async function info(c: Ctx) {
  const rows = await c.db.rows('select id, area, title, body, words, route, status from knowledge_articles order by title');
  return {
    active: c.modbot.settings.active,
    off: c.modbot.settings.commandsOff,
    rooms: Object.fromEntries([...c.modbot.rooms].filter(([, r]) => !r.active || r.off.length).map(([id, r]) => [id, { active: r.active, off: r.off }])),
    articles: rows.map((r) => ({ id: r.id as string, area: r.area as string, title: r.title as string, body: r.body as string, words: r.words as string, route: r.route as string, hidden: r.status === 'hidden' })),
  };
}

export const USE = ['open', 'command', 'help', 'missed', 'left', 'went', 'quiet'] as const;
const PLACES = ['global', 'room', 'private', 'profile', 'mein', 'council', 'other'];
const STAGES = ['subject', 'reason', 'details', 'confirm'];
/** Sums of what is used. Only names from fixed lists are taken, so nothing somebody typed can end up here. */
export async function use(c: Ctx, me: Me, kind: (typeof USE)[number], key: string) {
  if ((me.row.prefs as { statistics?: boolean } | null)?.statistics === false) return;
  const known = { open: PLACES, command: COMMANDS.map((x) => x.id as string), help: null, missed: [''], left: STAGES, went: KNOWLEDGE.map((a) => a.route ?? ''), quiet: [''] }[kind];
  const ok = known ? known.includes(key) : KNOWLEDGE.some((a) => a.id === key) || !!(await c.db.one('select 1 from knowledge_articles where id = $1', [key]));
  if (ok) count(c, `modbot.${kind}`, key);
}

/** The own reports and how far they are. What was decided about somebody else is not part of it. */
export async function myReports(c: Ctx, me: Me) {
  const rows = await c.db.rows('select number, category, status, object_type, message_id, created_at, resolved_at from cases where reporter_id = $1 order by created_at desc limit 30', [me.id]);
  return rows.map((r) => ({ number: r.number as number, category: r.category as string, what: (r.object_type ?? (r.message_id ? 'message' : 'person')) as string, state: r.status === 'resolved' ? ('done' as const) : r.status === 'open' ? ('received' as const) : ('review' as const), at: r.created_at as number, doneAt: (r.resolved_at ?? undefined) as number | undefined }));
}

/* ---------------------------------------------------------------- council */

const need = (c: Ctx, me: Me, action: string, id = '*', reason?: string) => requirePermission(c.db, me, 'modbot.manage', { action, objectType: 'modbot', objectId: id, reason });

export async function council(c: Ctx, me: Me) {
  const manage = may(me, 'modbot.manage');
  if (!manage) await requirePermission(c.db, me, 'report.read', { action: 'modbot.read', objectType: 'modbot', objectId: '*' });
  const [queue, rooms, articles, week, uses] = await Promise.all([
    c.db.rows(`select s.*, r.name as room, m.text, m.deleted, (select count(*) from mod_signals o where o.user_id = s.user_id and o.created_at > now() - interval '30 days') as earlier
        from mod_signals s join rooms r on r.id = s.room_id left join messages m on m.id = s.message_id where s.status = 'open' and s.user_id <> $1 order by s.created_at limit 100`, [me.id]),
    c.db.rows(`select r.id, r.name, b.active, b.hints, b.commands_off from rooms r left join room_modbot b on b.room_id = r.id where r.kind in ('open', 'moderated') and r.area_id is null and r.status = 'active' order by r.position, r.name`),
    manage ? c.db.rows('select k.*, (select count(*) from knowledge_versions v where v.article_id = k.id) as versions from knowledge_articles k order by title') : [],
    c.db.rows(`select rule, step, count(*) as n from mod_signals where created_at > now() - interval '30 days' group by rule, step`),
    manage ? (c.stats.flush(c).catch(() => {}), c.db.rows(`select metric, dim, sum(value)::float8 as n from metrics_daily where metric like 'modbot.%' and day > $1::date - 30 group by metric, dim order by n desc`, [berlinDay()])) : [],
  ]);
  return {
    manage,
    settings: c.modbot.settings,
    queue: queue.map((r) => ({ id: r.id as number, roomId: r.room_id as Id, room: r.room as string, rule: r.rule as RuleId, detail: r.detail as string, userId: r.user_id as Id, messageId: (r.message_id ?? undefined) as Id | undefined, text: r.deleted ? null : ((r.text ?? null) as string | null), earlier: (r.earlier as number) - 1, at: r.created_at as number })),
    people: await c.people.views(queue.map((r) => r.user_id)),
    rooms: rooms.map((r) => ({ id: r.id as Id, name: r.name as string, active: r.active !== false, hints: r.hints !== false, off: (r.commands_off ?? []) as string[] })),
    articles: articles.map((r) => ({ id: r.id as string, area: r.area as string, title: r.title as string, body: r.body as string, words: r.words as string, route: r.route as string, hidden: r.status === 'hidden', version: r.version as number, versions: r.versions as number, at: r.updated_at as number })),
    signals: week.map((r) => ({ rule: r.rule as RuleId, step: r.step as Step, n: r.n as number })),
    use: uses.map((r) => ({ kind: (r.metric as string).slice(7), key: r.dim as string, n: r.n as number })),
  };
}

export async function setSettings(c: Ctx, me: Me, s: ModbotSettings, reason: string) {
  await need(c, me, 'modbot.settings', 'settings', reason);
  const words = (l: string[]) => [...new Set(l.map((w) => cleanLine(w, 60).toLowerCase()).filter((w) => w.length >= 3))].slice(0, 200);
  const next: ModbotSettings = { ...s, insults: words(s.insults), threats: words(s.threats), safeDomains: words(s.safeDomains), commandsOff: s.commandsOff.filter((x) => COMMANDS.some((k) => k.id === x) && !(ALWAYS_ON as string[]).includes(x)) };
  if (!(next.remindAt < next.pauseAt && next.pauseAt < next.handoverAt)) throw conflict('Die Stufen müssen aufeinander folgen.');
  const old = c.modbot.settings;
  await c.db.tx(async (q) => {
    await q.run(`insert into settings (key, value, updated_by) values ('modbot', $1, $2) on conflict (key) do update set value = $1, updated_by = $2, updated_at = now()`, [JSON.stringify(next), me.id]);
    const show = (v: unknown) => (Array.isArray(v) ? `${v.length} Einträge` : JSON.stringify(v)).slice(0, 200);
    await audit(q, me, { permission: 'modbot.manage', action: 'modbot.settings', objectType: 'modbot', objectId: 'settings', reason, diff: (Object.keys(next) as (keyof ModbotSettings)[]).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(next[k])).map((k) => ({ field: k, before: show(old[k]), after: show(next[k]) })) });
  });
  await c.modbot.load(c.db);
  c.hub.toAll({ t: 'config' });
}

export async function setRoom(c: Ctx, me: Me, roomId: Id, r: { active: boolean; hints: boolean; off: string[] }) {
  await need(c, me, 'modbot.room', roomId);
  if (!(await c.db.one('select 1 from rooms where id = $1', [roomId]))) throw notFound('Diesen Raum gibt es nicht.');
  const off = r.off.filter((x) => COMMANDS.some((k) => k.id === x) && !(ALWAYS_ON as string[]).includes(x));
  await c.db.tx(async (q) => {
    await q.run('insert into room_modbot (room_id, active, hints, commands_off, updated_by) values ($1, $2, $3, $4, $5) on conflict (room_id) do update set active = $2, hints = $3, commands_off = $4, updated_by = $5, updated_at = now()', [roomId, r.active, r.hints, off, me.id]);
    await audit(q, me, { permission: 'modbot.manage', action: 'modbot.room', objectType: 'room', objectId: roomId, diff: [{ field: 'active', after: String(r.active) }, { field: 'hints', after: String(r.hints) }] });
  });
  await c.modbot.load(c.db);
  c.hub.toAll({ t: 'config' });
}

/** A person looks at what a rule noticed: either nothing was wrong, or it becomes a case like any other. */
export async function handle(c: Ctx, me: Me, id: number, action: 'dismiss' | 'case', reason: string): Promise<{ number?: number }> {
  const s = await c.db.one('select s.*, to_jsonb(r) as room, m.text, m.deleted from mod_signals s join rooms r on r.id = s.room_id left join messages m on m.id = s.message_id where s.id = $1', [id]);
  const scope = s ? roomScope(s.room) : { kind: 'case' as const };
  const permission = action === 'case' ? ('report.assign' as const) : ('report.resolve' as const);
  const entry = { permission, scope, action: `signal.${action}`, objectType: 'signal', objectId: String(id), reason };
  if (!may(me, permission, { scope: { kind: 'case' } })) await requirePermission(c.db, me, permission, entry);
  if (!s || s.status !== 'open' || s.user_id === me.id) throw notFound('Dieser Hinweis ist schon erledigt.');
  const number = await c.db.tx(async (q) => {
    const n = await q.run(`update mod_signals set status = $2, handled_by = $3, handled_at = now() where id = $1 and status = 'open'`, [id, action === 'case' ? 'case' : 'dismissed', me.id]);
    if (!n) throw conflict('Jemand anderes war schneller.');
    await audit(q, me, entry);
    if (action !== 'case') return undefined;
    const r = (await q.one(
      `insert into cases (category, priority, status, reporter_id, subject_id, message_id, channel_id, excerpt, note) values ($1, $2, 'open', $3, $4, $5, $6, $7, $8)
       on conflict do nothing returning id, number`,
      [RULES[s.rule as RuleId].category, s.rule === 'threat' ? 'high' : 'normal', me.id, s.user_id, s.message_id, s.room_id, s.deleted ? null : ((s.text as string | null)?.slice(0, 300) ?? null), `Hinweis von ModBOT, geprüft durch das Team. ${RULES[s.rule as RuleId].label}: ${s.detail}. ${reason}`.slice(0, 500)],
    )) as Row | undefined;
    if (!r) throw conflict('Dazu gibt es schon einen offenen Fall von dir.');
    await q.run(`insert into case_events (case_id, actor_id, text) values ($1, $2, 'Aus einem Hinweis von ModBOT übernommen')`, [r.id, me.id]);
    return r.number as number;
  });
  if (action === 'case') count(c, 'modbot.handover', s.rule);
  c.hub.toAll({ t: 'case' }, (x) => x.team);
  return { number };
}

/* -------------------------------------------------------------- knowledge */

export interface ArticleInput {
  area: string;
  title: string;
  body: string;
  words: string;
  route: string;
  hidden: boolean;
}
export async function saveArticle(c: Ctx, me: Me, id: string, a: ArticleInput) {
  await need(c, me, 'knowledge.save', id);
  const built = KNOWLEDGE.find((k) => k.id === id);
  const area = built?.area ?? (Object.hasOwn(KNOWLEDGE_AREAS, a.area) ? a.area : 'start');
  await c.db.tx(async (q) => {
    const r = (await q.one(
      `insert into knowledge_articles (id, area, title, body, words, route, status, updated_by) values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (id) do update set title = $3, body = $4, words = $5, route = $6, status = $7, version = knowledge_articles.version + 1, updated_by = $8, updated_at = now() returning *`,
      [id, area, cleanLine(a.title, 80), clean(a.body).trim(), cleanLine(a.words, 300), a.route, a.hidden ? 'hidden' : 'published', me.id],
    ))!;
    await q.run('insert into knowledge_versions (article_id, version, title, body, words, route, status, by) values ($1, $2, $3, $4, $5, $6, $7, $8)', [id, r.version, r.title, r.body, r.words, r.route, r.status, me.id]);
    await audit(q, me, { permission: 'modbot.manage', action: 'knowledge.save', objectType: 'article', objectId: id, diff: [{ field: 'version', after: String(r.version) }] });
  });
  c.hub.toAll({ t: 'config' });
}
export async function versions(c: Ctx, me: Me, id: string) {
  await need(c, me, 'knowledge.read', id);
  return (await c.db.rows('select v.*, p.nick from knowledge_versions v left join profiles p on p.user_id = v.by where article_id = $1 order by version desc limit 50', [id])).map((r) => ({ version: r.version as number, title: r.title as string, body: r.body as string, words: r.words as string, route: r.route as string, hidden: r.status === 'hidden', by: (r.nick ?? 'ONYVIQ') as string, at: r.at as number }));
}
/** Back to the article that comes with the app, or away with an own one. */
export async function dropArticle(c: Ctx, me: Me, id: string) {
  await need(c, me, 'knowledge.drop', id);
  await c.db.tx(async (q) => {
    if (!(await q.run('delete from knowledge_articles where id = $1', [id]))) throw notFound('Diesen Artikel gibt es nicht.');
    await audit(q, me, { permission: 'modbot.manage', action: 'knowledge.drop', objectType: 'article', objectId: id });
  });
  c.hub.toAll({ t: 'config' });
}

/** Handled hints are kept for a month, then they are gone. */
export const tidyModbot = (c: Ctx) => c.db.run(`delete from mod_signals where created_at < now() - interval '30 days' and status <> 'open' or created_at < now() - interval '90 days'`);
export const ruleIds = RULE_IDS;
