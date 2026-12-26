import { z } from 'zod';
import { COMMANDS, type CommandId } from '../../src/domain/commands';
import { EVENT_AUDIENCE, EVENT_CATEGORIES, type EventAudience } from '../../src/domain/events';
import { AWARD_GLYPHS, AWARD_RULES, COSMETICS, type AwardRule } from '../../src/domain/identity';
import { LISTING_DAYS, type ListingKind } from '../../src/domain/market';
import { RULE_IDS } from '../../src/domain/modRules';
import { REGIONS } from '../../src/domain/regions';
import { TRAFFIC_KINDS, type TrafficKind } from '../../src/domain/traffic';
import * as dashboard from './dashboard';
import * as events from './events';
import * as market from './market';
import * as modbot from './modbot';
import * as reputation from './reputation';
import type { Wiring } from './routes';
import * as traffic from './traffic';

/** Routes of version 0.10: identity, dashboard, quiet time, ModBOT, traffic, events, market. */
export function companionRoutes({ ctx, route, module }: Wiring) {
  const id = z.uuid();
  const reason = z.string().trim().min(8, 'Bitte begründe die Entscheidung (mindestens 8 Zeichen).').max(300);
  const search = z.string().trim().min(2).max(60).optional();
  const region = z.string().max(6).refine((r) => Object.hasOwn(REGIONS, r), 'Diese Region gibt es nicht.');
  const one = <T extends string>(o: Record<T, unknown>) => z.enum(Object.keys(o) as [T, ...T[]]);
  const https = z.string().trim().max(300).refine((s) => s === '' || (/^https:\/\/[^\s]+$/.test(s) && URL.canParse(s)), 'Bitte gib eine Adresse mit https:// an.');
  const roomId = z.string().regex(/^(global|r-[a-z0-9-]{1,40})$/);
  const loose = z.record(z.string().max(20), z.unknown());

  /* ------------------------------------------------------------ identity */

  route('PUT', '/look', { body: loose }, (me, { body }) => reputation.setLook(ctx, me, body));
  route('GET', '/council/identity', {}, (me) => reputation.manageAwards(ctx, me));
  const award = z.object({
    kind: z.enum(['title', 'badge']),
    name: z.string().trim().min(2).max(40),
    description: z.string().trim().max(200).default(''),
    criteria: z.string().trim().min(3, 'Bitte schreibe, wofür es sie gibt.').max(200),
    glyph: z.enum(AWARD_GLYPHS),
    rule: one<AwardRule>(AWARD_RULES).nullable(),
    threshold: z.number().int().min(1).max(100_000).nullable(),
    active: z.boolean(),
    reason,
  });
  route('POST', '/council/awards', { body: award }, (me, { body }) => reputation.saveAward(ctx, me, undefined, body, body.reason));
  route('PUT', '/council/awards/:award', { params: { award: z.string().regex(/^[a-z0-9-]{2,40}$/) }, body: award }, (me, { p, body }) => reputation.saveAward(ctx, me, p.award, body, body.reason));
  route('PUT', '/council/cosmetics', { body: z.object({ off: z.array(z.enum(COSMETICS.map((x) => x.id) as [string, ...string[]])).max(COSMETICS.length), reason }) }, (me, { body }) => reputation.setCosmeticsOff(ctx, me, body.off, body.reason));
  route('POST', '/council/accounts/:user/recognition/correct', { body: z.object({ award: z.string().max(40).optional(), legend: z.boolean().optional(), reason }).refine((b) => (b.award === undefined) !== (b.legend === undefined)) }, (me, { p, body }) => reputation.correct(ctx, me, p.user!, body));

  /* ------------------------------------------------ dashboard, quiet time */

  route('GET', '/dashboard', {}, (me) => dashboard.read(ctx, me));
  route('PUT', '/dashboard', { body: loose }, (me, { body }) => dashboard.save(ctx, me, body));
  route('DELETE', '/dashboard', {}, (me) => dashboard.reset(ctx, me));
  route('GET', '/council/dashboard', {}, (me) => dashboard.council(ctx, me));
  route('PUT', '/council/dashboard', { body: z.object({ layout: loose, reason }) }, (me, { body }) => dashboard.setDefault(ctx, me, body.layout, body.reason));
  const flag = z.boolean().default(false);
  route('PUT', '/quiet', { body: z.object({ hours: z.number().min(0.25).max(72), pause: flag, noReactions: flag, noSystem: flag, people: z.array(id).max(50).default([]) }) }, (me, { body }) => dashboard.setQuiet(ctx, me, body));
  route('DELETE', '/quiet', {}, (me) => dashboard.setQuiet(ctx, me, null));

  /* -------------------------------------------------------------- reports */

  // Also there while the assistant is switched off: following a report is no extra.
  route('GET', '/reports/mine', { evenIfLocked: true }, (me) => modbot.myReports(ctx, me));

  /* --------------------------------------------------------------- ModBOT */

  module('modbot');
  route('GET', '/modbot', {}, () => modbot.info(ctx));
  route('POST', '/modbot/count', { body: z.object({ kind: z.enum(modbot.USE), key: z.string().max(60).default('') }) }, (me, { body }) => modbot.use(ctx, me, body.kind, body.key));
  route('GET', '/council/modbot', {}, (me) => modbot.council(ctx, me));
  const words = z.array(z.string().trim().max(60)).max(200);
  const commands = z.array(z.enum(COMMANDS.map((x) => x.id) as [CommandId, ...CommandId[]])).max(COMMANDS.length);
  const settings = z.object({
    active: z.boolean(),
    rules: z.object(Object.fromEntries(RULE_IDS.map((r) => [r, z.boolean()])) as Record<(typeof RULE_IDS)[number], z.ZodBoolean>),
    floodCount: z.number().int().min(4).max(30),
    floodSeconds: z.number().int().min(5).max(120),
    repeatCount: z.number().int().min(2).max(10),
    repeatMinutes: z.number().int().min(1).max(60),
    windowMinutes: z.number().int().min(5).max(240),
    remindAt: z.number().int().min(2).max(20),
    pauseAt: z.number().int().min(3).max(30),
    handoverAt: z.number().int().min(4).max(40),
    insults: words,
    threats: words,
    safeDomains: words,
    commandsOff: commands,
  });
  route('PUT', '/council/modbot', { body: z.object({ settings, reason }) }, (me, { body }) => modbot.setSettings(ctx, me, body.settings, body.reason));
  route('PUT', '/council/modbot/rooms/:room', { params: { room: roomId }, body: z.object({ active: z.boolean(), hints: z.boolean(), off: commands }) }, (me, { p, body }) => modbot.setRoom(ctx, me, p.room!, body));
  route('POST', '/council/modbot/signals/:signal', { params: { signal: z.string().regex(/^\d{1,15}$/) }, body: z.object({ action: z.enum(['dismiss', 'case']), reason }) }, (me, { p, body }) => modbot.handle(ctx, me, Number(p.signal), body.action, body.reason));
  const article = { article: z.string().regex(/^[a-z0-9-]{2,60}$/) };
  route('PUT', '/council/knowledge/:article', { params: article, body: z.object({ area: z.string().max(20), title: z.string().trim().min(3).max(80), body: z.string().trim().min(10).max(2000), words: z.string().max(300).default(''), route: z.string().regex(/^(\/[a-z0-9/-]{0,60})?$/).default(''), hidden: z.boolean().default(false) }) }, (me, { p, body }) => modbot.saveArticle(ctx, me, p.article!, body));
  route('GET', '/council/knowledge/:article', { params: article }, (me, { p }) => modbot.versions(ctx, me, p.article!));
  route('DELETE', '/council/knowledge/:article', { params: article }, (me, { p }) => modbot.dropArticle(ctx, me, p.article!));

  /* -------------------------------------------------------------- traffic */

  module('traffic');
  const kind = z.enum(TRAFFIC_KINDS as [TrafficKind, ...TrafficKind[]]);
  route('GET', '/traffic', { query: z.object({ region: region.optional(), kind: kind.optional() }) }, (me, { query }) => traffic.list(ctx, me, query));
  route('POST', '/traffic', { body: z.object({ kind, region, place: z.string().trim().min(3, 'Bitte nenne den Ort oder die Straße.').max(80), details: z.string().trim().max(400).default(''), official: z.object({ name: z.string().trim().min(3).max(80), url: https.refine((s) => s !== '', 'Bitte nenne die Quelle.'), hours: z.number().int().min(1).max(24 * 60) }).optional() }) }, (me, { body }) => traffic.create(ctx, me, body));
  route('PUT', '/traffic/:report/vote', { body: z.object({ still: z.boolean() }) }, (me, { p, body }) => traffic.vote(ctx, me, p.report!, body.still));
  route('GET', '/council/traffic', {}, (me) => traffic.council(ctx, me));
  route('POST', '/council/traffic/:report', { body: z.object({ status: z.enum(['over', 'removed']), reason }) }, (me, { p, body }) => traffic.moderate(ctx, me, p.report!, body.status, body.reason));

  /* --------------------------------------------------------------- market */

  module('market');
  const listing = z.object({
    kind: z.enum(['offer', 'request', 'ad'] as [ListingKind, ...ListingKind[]]),
    category: z.string().max(20),
    title: z.string().trim().min(5, 'Mindestens 5 Zeichen.').max(80),
    body: z.string().trim().min(10, 'Bitte beschreibe es etwas genauer.').max(2000),
    price: z.string().trim().max(40).default(''),
    region: region.optional(),
    city: z.string().trim().max(60).default(''),
    provider: z.string().trim().max(200).default(''),
    link: https.default(''),
    days: z.number().int().refine((d) => (LISTING_DAYS as readonly number[]).includes(d)),
  });
  route('GET', '/market', { query: z.object({ show: z.enum(['market', 'ads', 'own']).default('market'), kind: z.enum(['offer', 'request', 'ad']).optional(), category: z.string().max(20).optional(), region: region.optional(), q: search, before: z.coerce.number().min(0).max(8.64e15).optional() }) }, (me, { query }) => market.list(ctx, me, query));
  route('POST', '/market', { body: listing }, (me, { body }) => market.save(ctx, me, body));
  route('PUT', '/market/:listing', { body: listing }, (me, { p, body }) => market.save(ctx, me, body, p.listing));
  route('POST', '/market/:listing', { body: z.object({ action: z.enum(['pause', 'resume', 'extend', 'end']) }) }, (me, { p, body }) => market.manage(ctx, me, p.listing!, body.action));
  route('GET', '/council/market', { query: z.object({ show: z.enum(['review', 'active', 'all']).default('review') }) }, (me, { query }) => market.council(ctx, me, query.show));
  route('POST', '/council/market/:listing', { body: z.object({ approve: z.boolean(), reason: z.string().trim().max(300).default('') }).refine((b) => b.approve || b.reason.length >= 8, { path: ['reason'], message: 'Bitte nenne den Grund.' }) }, (me, { p, body }) => market.decide(ctx, me, p.listing!, body.approve, body.reason));
  module(undefined);

  /* --------------------------------------------------------------- events */

  const audience = one<EventAudience>(EVENT_AUDIENCE);
  const category = z.enum(Object.keys(EVENT_CATEGORIES) as [string, ...string[]]);
  const place = z.string().trim().max(120);
  const event = z.object({ title: z.string().trim().min(3).max(60), description: z.string().trim().max(2000).default(''), roomId: roomId.optional(), startsAt: z.number().int(), hours: z.number().int().min(1).max(72).default(2), audience: audience.optional(), category: category.optional(), region: region.optional(), place: place.default(''), link: https.default(''), provider: z.string().trim().max(120).default('') });
  route('GET', '/events/all', { query: z.object({ show: z.enum(['next', 'mine', 'own']).default('next'), region: region.optional(), category: category.optional(), audience: audience.optional(), q: search, until: z.coerce.number().min(0).max(8.64e15).optional() }) }, (me, { query }) => events.list(ctx, me, query));
  route('POST', '/events', { body: event }, (me, { body }) => events.submit(ctx, me, body));
  route('PUT', '/events/:event/answer', { body: z.object({ state: z.enum(['going', 'saved']).nullable() }) }, (me, { p, body }) => events.attend(ctx, me, p.event!, body.state));
  route('PATCH', '/events/:event', { body: z.object({ startsAt: z.number().int().optional(), hours: z.number().int().min(1).max(72).optional(), place: place.optional(), description: z.string().trim().max(2000).optional(), note: z.string().trim().min(5, 'Bitte schreibe kurz, was sich ändert.').max(300) }) }, (me, { p, body }) => events.change(ctx, me, p.event!, body));
  route('POST', '/events/:event/cancel', { body: z.object({ reason }) }, (me, { p, body }) => events.decide(ctx, me, p.event!, false, body.reason));
  route('POST', '/council/events', { body: event }, (me, { body }) => events.submit(ctx, me, body, true));
}
