import fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { INTERESTS, REACTIONS, REPORT_CATEGORIES, type Role } from '../../src/domain/types';
import { ROLE_PERMISSIONS } from '../../src/domain/permissions';
import { TITLE_META } from '../../src/domain/reputation';
import * as account from './account';
import { requirePermission } from './audit';
import * as chat from './chat';
import type { Config } from './config';
import * as council from './council';
import { Keys } from './crypto';
import type { Ctx, Log } from './ctx';
import { Db } from './db';
import * as direct from './direct';
import { AppError, forbidden, invalid, notFound, unauthorized } from './errors';
import { housekeeping } from './housekeeping';
import { Hub, type Conn } from './hub';
import { createMailer, type Mailer } from './mail';
import * as media from './media';
import { People } from './people';
import * as privacy from './privacy';
import { assertEndpoint, Pusher } from './push';
import { assertMayWrite, authenticate, may, readCookie, requestToken, setCookie, cookieName, type Me } from './session';
import { Buckets } from './throttle';

export interface App {
  server: FastifyInstance;
  ctx: Ctx;
  close(): Promise<void>;
}

const id = z.uuid();
const channelId = z.string().min(1).max(60);
const reason = z.string().trim().min(8, 'Bitte begründe die Entscheidung (mindestens 8 Zeichen).').max(300);
const roomName = z.string().trim().min(3).max(40);
const roomText = z.string().trim().min(10).max(280);
const interests = z.array(z.enum(INTERESTS)).max(INTERESTS.length).transform((x) => [...new Set(x)]);
const password = z.string().max(400);
const none = z.object({}).loose();

export async function buildApp(cfg: Config, opts: { log?: Log; mailer?: Mailer; push?: ConstructorParameters<typeof Pusher>[4]; version?: string } = {}): Promise<App> {
  const server = fastify({
    logger: opts.log ? false : { level: cfg.LOG_LEVEL },
    logController: new LogController({ disableRequestLogging: true }),
    // Exactly one proxy (nginx) on this machine may name the client address.
    trustProxy: cfg.TRUST_PROXY ? '127.0.0.1' : false,
    bodyLimit: 64 * 1024,
    requestTimeout: 15_000,
    forceCloseConnections: true,
  });
  const log: Log = opts.log ?? server.log;
  const counters = { messages: 0, errors: 0, rejected: 0, dropped: 0 };
  const db = new Db(cfg.DATABASE_URL, cfg.DB_POOL, (e) => log.warn({ err: e.message }, 'idle database connection lost'));
  const hub = new Hub({
    max: cfg.MAX_CONNECTIONS,
    maxPerUser: cfg.MAX_CONNECTIONS_PER_USER,
    counters,
    onPresence: (ids) =>
      void people
        .views(ids)
        .then((list) => hub.toAll({ t: 'people', people: list }))
        .catch((e: Error) => log.warn({ err: e.message }, 'presence update failed')),
  });
  const people = new People(db, hub.isOnline);
  const ctx: Ctx = { cfg, db, hub, people, log, counters, keys: new Keys(cfg.APP_SECRET), mail: opts.mailer ?? createMailer(cfg), push: new Pusher(cfg, db, hub, people, opts.push) };

  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  let closing = false;

  /* ---------------------------------------------------- request handling */

  const reads = new Buckets(15, 90);
  const writes = new Buckets(6, 40);
  const anonymous = new Buckets(4, 40);

  server.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });

  server.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof AppError) {
      if (err.status === 429) reply.header('retry-after', Math.ceil(Number(err.extra.waitMs ?? 1000) / 1000));
      return reply.code(err.status).send({ error: err.code, message: err.message, ...err.extra });
    }
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'invalid', message: 'Bitte prüfe deine Angaben.', fields: Object.fromEntries(err.issues.map((i) => [i.path.join('.'), i.message])) });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'invalid', message: 'Die Anfrage war nicht lesbar.' });
    counters.errors++;
    // Route pattern instead of the address, message instead of the data.
    log.error({ route: req.routeOptions.url, method: req.method, err: err.message, code: (err as { code?: string }).code, stack: err.stack?.split('\n').slice(0, 6) }, 'request failed');
    return reply.code(503).send({ error: 'unavailable', message: 'Gerade nicht erreichbar. Bitte versuche es gleich noch einmal.' });
  });

  const sameOrigin = (origin: string | undefined) => origin === cfg.APP_ORIGIN;

  interface Call<B, Q> {
    req: FastifyRequest;
    reply: FastifyReply;
    body: B;
    query: Q;
    p: Record<string, string>;
  }
  type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  interface Spec<B extends z.ZodType, Q extends z.ZodType> {
    body?: B;
    query?: Q;
    /** Ids in the path, checked as UUID unless listed as `channel` or `room`. */
    params?: Record<string, z.ZodType>;
  }

  function guard(req: FastifyRequest) {
    // SameSite cookies plus an exact origin check: other sites cannot act on behalf of a member.
    if (req.method !== 'GET' && !sameOrigin(req.headers.origin)) throw forbidden('Unzulässige Herkunft.', 'origin');
  }

  function params(req: FastifyRequest, spec: Record<string, z.ZodType> = {}) {
    return Object.fromEntries(
      Object.entries(req.params as Record<string, string>).map(([k, v]) => {
        const r = (spec[k] ?? id).safeParse(v);
        if (!r.success) throw notFound();
        return [k, r.data as string];
      }),
    );
  }

  function open<B extends z.ZodType = typeof none, Q extends z.ZodType = typeof none>(method: Method, url: string, spec: Spec<B, Q>, fn: (c: Call<z.output<B>, z.output<Q>>) => unknown) {
    server.route({
      method,
      url: `/api${url}`,
      handler: async (req, reply) => {
        guard(req);
        if (!anonymous.take(req.ip)) throw new AppError(429, 'rate_limited', 'Zu viele Anfragen. Bitte warte kurz.', { waitMs: 2000 });
        const out = await fn({ req, reply, body: (spec.body ?? none).parse(req.body ?? {}) as z.output<B>, query: (spec.query ?? none).parse(req.query ?? {}) as z.output<Q>, p: params(req, spec.params) });
        return out ?? { ok: true };
      },
    });
  }

  function route<B extends z.ZodType = typeof none, Q extends z.ZodType = typeof none>(
    method: Method,
    url: string,
    spec: Spec<B, Q> & { evenIfLocked?: boolean },
    fn: (me: Me, c: Call<z.output<B>, z.output<Q>>) => unknown,
  ) {
    server.route({
      method,
      url: `/api${url}`,
      handler: async (req, reply) => {
        guard(req);
        const me = await authenticate(ctx, requestToken(ctx, req));
        if (!me) {
          if (!anonymous.take(req.ip)) throw new AppError(429, 'rate_limited', 'Zu viele Anfragen. Bitte warte kurz.', { waitMs: 2000 });
          throw unauthorized();
        }
        if (!(method === 'GET' ? reads : writes).take(me.id)) throw new AppError(429, 'rate_limited', 'Zu viele Anfragen. Bitte warte kurz.', { waitMs: 2000 });
        if (me.actor.suspended && !spec.evenIfLocked) throw forbidden(me.row.status === 'deletion_pending' ? 'Dein Konto ist zur Löschung vorgemerkt.' : 'Dein Konto ist gesperrt.', 'locked');
        const out = await fn(me, { req, reply, body: (spec.body ?? none).parse(req.body ?? {}) as z.output<B>, query: (spec.query ?? none).parse(req.query ?? {}) as z.output<Q>, p: params(req, spec.params) });
        return out ?? { ok: true };
      },
    });
  }

  const start = (reply: FastifyReply, token: string) => setCookie(ctx, reply, token);

  /* --------------------------------------------------------- public area */

  open('GET', '/config', {}, () => ({ ...account.features(ctx), version: opts.version ?? 'dev' }));
  open('GET', '/nick', { query: z.object({ nick: z.string().max(60) }) }, async ({ query, req }) => account.nickAvailable(ctx, query.nick, (await authenticate(ctx, requestToken(ctx, req)))?.id));
  open(
    'POST',
    '/register',
    { body: z.object({ nick: z.string().max(60), birthDate: z.string().max(10), email: z.string().max(254), password, adultConfirmed: z.boolean(), termsAccepted: z.boolean(), invite: z.string().max(40).optional(), interests: interests.default([]) }) },
    async ({ body, req, reply }) => start(reply, await account.register(ctx, body, req.ip, req.headers['user-agent'])),
  );
  open('POST', '/login', { body: z.object({ email: z.string().max(254), password, code: z.string().max(30).optional() }) }, async ({ body, req, reply }) => start(reply, await account.login(ctx, body, req.ip, req.headers['user-agent'])));
  open('POST', '/password/forgot', { body: z.object({ email: z.string().max(254) }) }, ({ body, req }) => account.requestReset(ctx, body.email, req.ip));
  open('POST', '/password/reset', { body: z.object({ token: z.string().max(100), password }) }, ({ body }) => account.resetPassword(ctx, body.token, body.password));
  open('POST', '/verify', { body: z.object({ token: z.string().max(100) }) }, ({ body }) => account.verifyEmail(ctx, body.token));

  /* ------------------------------------------------------------- account */

  route('GET', '/bootstrap', { evenIfLocked: true }, (me) => account.bootstrap(ctx, me));
  route('POST', '/logout', { evenIfLocked: true }, async (me, { reply }) => {
    await db.run('delete from sessions where id = $1', [me.sessionId]);
    hub.closeWhere((x) => x.sessionId === me.sessionId);
    setCookie(ctx, reply, null);
  });
  route('GET', '/sessions', {}, async (me) => (await db.rows('select id, device, created_at, seen_at from sessions where user_id = $1 and expires_at > now() order by seen_at desc', [me.id])).map((s) => ({ id: s.id, device: s.device, createdAt: s.created_at, seenAt: s.seen_at, current: s.id === me.sessionId })));
  route('DELETE', '/sessions/:session', {}, async (me, { p }) => {
    await db.run('delete from sessions where id = $1 and user_id = $2', [p.session, me.id]);
    hub.closeWhere((x) => x.sessionId === p.session && x.userId === me.id);
  });
  route('POST', '/password', { body: z.object({ current: password, password }) }, async (me, { body }) => {
    await account.confirmPassword(ctx, me, body.current);
    await account.setPassword(ctx, me.id, body.password, me.sessionId);
  });
  route('POST', '/verify/send', {}, async (me) => {
    if (!ctx.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
    if (!me.row.email_verified_at) await account.sendVerification(ctx, me.id, me.row.email);
  });
  route('POST', '/2fa/start', { body: z.object({ password }) }, (me, { body }) => account.startTotp(ctx, me, body.password));
  route('POST', '/2fa/enable', { body: z.object({ code: z.string().max(30) }) }, (me, { body }) => account.enableTotp(ctx, me, body.code));
  route('POST', '/2fa/disable', { body: z.object({ password }) }, (me, { body }) => account.disableTotp(ctx, me, body.password));
  route('GET', '/export', { evenIfLocked: true }, (me, { reply }) => {
    reply.header('content-disposition', 'attachment; filename="onyviq-meine-daten.json"');
    return privacy.exportData(ctx, me);
  });
  route('POST', '/account/delete', { body: z.object({ password }), evenIfLocked: true }, async (me, { body, reply }) => {
    await privacy.requestDeletion(ctx, me, body.password);
    setCookie(ctx, reply, null);
  });
  route('POST', '/account/keep', { evenIfLocked: true }, async (me) => void (await privacy.cancelDeletion(ctx, me)));
  route(
    'PATCH',
    '/profile',
    {
      body: z.object({
        nick: z.string().max(60).optional(),
        presence: z.enum(['online', 'away', 'dnd', 'open', 'invisible']).optional(),
        interests: interests.optional(),
        interestsVisible: z.boolean().optional(),
        title: z.enum(Object.keys(TITLE_META) as (keyof typeof TITLE_META)[]).nullable().optional(),
        bio: z.string().max(400).optional(),
      }),
    },
    (me, { body }) => account.patchProfile(ctx, me, body),
  );
  route('PATCH', '/prefs', { body: z.record(z.string().max(40), z.union([z.string().max(40), z.number(), z.boolean()])) }, (me, { body }) => account.patchPrefs(ctx, me, body));
  route('POST', '/sanctions/:sanction/seen', { evenIfLocked: true }, async (me, { p }) => void (await db.run('update sanctions set seen_at = now() where id = $1 and user_id = $2', [p.sanction, me.id])));
  route('POST', '/sanctions/:sanction/appeal', { body: z.object({ text: z.string().trim().min(10).max(1000) }), evenIfLocked: true }, (me, { p, body }) => council.appeal(ctx, me, p.sanction!, body.text));

  route('POST', '/push', { body: z.object({ endpoint: z.string().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }), timeZone: z.string().max(60).default('Europe/Berlin') }) }, async (me, { body }) => {
    if (!ctx.push.enabled) throw new AppError(503, 'push_off', 'Push-Nachrichten sind nicht eingerichtet.');
    assertEndpoint(body.endpoint);
    await db.run(
      `insert into push_subscriptions (user_id, session_id, endpoint, p256dh, auth, time_zone) values ($1, $2, $3, $4, $5, $6)
       on conflict (endpoint) do update set user_id = $1, session_id = $2, p256dh = $4, auth = $5, time_zone = $6`,
      [me.id, me.sessionId, body.endpoint, body.keys.p256dh, body.keys.auth, body.timeZone],
    );
  });
  route('DELETE', '/push', { body: z.object({ endpoint: z.string().max(1000) }) }, async (me, { body }) => void (await db.run('delete from push_subscriptions where endpoint = $1 and user_id = $2', [body.endpoint, me.id])));

  /* -------------------------------------------------------------- people */

  route('GET', '/people/:person', {}, (_me, { p }) => account.getProfile(ctx, p.person!));
  route('GET', '/people', { query: z.object({ q: z.string().trim().min(1).max(20) }) }, async (_me, { query }) =>
    people.views((await db.rows(`select p.user_id from profiles p join users u on u.id = p.user_id where u.status = 'active' and p.nick ilike $1 order by length(p.nick), p.nick limit 8`, [`${query.q.replace(/[\\%_]/g, '\\$&')}%`])).map((r) => r.user_id)),
  );
  const onOff = z.object({ on: z.boolean() });
  route('PUT', '/people/:person/block', { body: onOff }, (me, { p, body }) => direct.setBlock(ctx, me, p.person!, body.on));
  route('PUT', '/people/:person/mute', { body: onOff }, (me, { p, body }) => direct.setMute(ctx, me, p.person!, body.on));

  /* ---------------------------------------------------------------- chat */

  const ch = { params: { channel: channelId } };
  const cursor = z.coerce.number().int().min(0);
  route('GET', '/channels/:channel/messages', { ...ch, query: z.object({ before: cursor.optional(), until: cursor.optional(), message: id.optional() }) }, async (me, { p, query }) =>
    chat.history(ctx, me, p.channel!, query.before, query.until ?? (query.message ? await chat.seqOf(ctx, p.channel!, query.message) : undefined)),
  );
  route('GET', '/channels/:channel/changes', { ...ch, query: z.object({ since: cursor }) }, (me, { p, query }) => chat.changes(ctx, me, p.channel!, query.since));
  route('GET', '/channels/:channel/search', { ...ch, query: z.object({ q: z.string().trim().min(2).max(60) }) }, (me, { p, query }) => chat.search(ctx, me, p.channel!, query.q));
  route('POST', '/messages', { body: z.object({ channelId, clientId: z.string().min(8).max(64), text: z.string().max(12_000), replyToId: id.optional(), mediaId: id.optional() }) }, (me, { body }) => chat.send(ctx, me, body));
  route('PATCH', '/messages/:message', { body: z.object({ text: z.string().max(12_000) }) }, (me, { p, body }) => chat.edit(ctx, me, p.message!, body.text));
  route('DELETE', '/messages/:message', {}, (me, { p }) => chat.remove(ctx, me, p.message!));
  route('POST', '/messages/:message/remove', { body: z.object({ reason }) }, (me, { p, body }) => chat.removeByTeam(ctx, me, p.message!, body.reason));
  route('PUT', '/messages/:message/reactions', { body: z.object({ kind: z.enum(REACTIONS.map((r) => r.kind)), on: z.boolean() }) }, (me, { p, body }) => chat.react(ctx, me, p.message!, body.kind, body.on));
  route('PUT', '/messages/:message/saved', { body: onOff }, async (me, { p, body }) => {
    if (!body.on) return void (await db.run('delete from saved_messages where user_id = $1 and message_id = $2', [me.id, p.message]));
    const m = await db.one('select channel_id from messages where id = $1 and deleted is null', [p.message]);
    if (!m) throw notFound('Diese Nachricht gibt es nicht.');
    await chat.openChannel(db, me, m.channel_id);
    const { n } = (await db.one('select count(*) as n from saved_messages where user_id = $1', [me.id]))!;
    if (n >= 200) throw invalid('Du hast schon 200 Nachrichten gespeichert.');
    await db.run('insert into saved_messages (user_id, message_id) values ($1, $2) on conflict do nothing', [me.id, p.message]);
  });

  /* --------------------------------------------------------------- rooms */

  const rm = { params: { room: channelId } };
  route('PUT', '/rooms/:room/member', { ...rm, body: onOff }, async (me, { p, body }) => {
    const { room } = await chat.openChannel(db, me, p.room!);
    if (!room || room.category === 'global') throw notFound('Diesen Raum gibt es nicht.');
    if (!body.on) return void (await db.run('delete from room_members where room_id = $1 and user_id = $2', [room.id, me.id]));
    if (room.status !== 'active') throw forbidden('Dieser Raum ist geschlossen.', 'room_closed');
    assertMayWrite(me);
    await db.run('insert into room_members (room_id, user_id) values ($1, $2) on conflict do nothing', [room.id, me.id]);
  });
  route('PUT', '/rooms/:room/favorite', { ...rm, body: onOff }, async (me, { p, body }) => {
    const { room } = await chat.openChannel(db, me, p.room!);
    if (!room) throw notFound('Diesen Raum gibt es nicht.');
    await db.run(body.on ? 'insert into room_favorites (room_id, user_id) values ($1, $2) on conflict do nothing' : 'delete from room_favorites where room_id = $1 and user_id = $2', [room.id, me.id]);
  });
  route(
    'PATCH',
    '/rooms/:room',
    {
      ...rm,
      body: z.object({
        name: roomName.optional(),
        description: roomText.optional(),
        rules: z.array(z.string().trim().min(3).max(120)).max(8).optional(),
        announcement: z.string().trim().max(200).nullable().optional(),
        slowModeSeconds: z.number().int().min(0).max(3600).optional(),
        status: z.enum(['active', 'closed', 'archived']).optional(),
        reason,
      }),
    },
    (me, { p, body: { reason: why, ...patch } }) => council.updateRoom(ctx, me, p.room!, patch, why),
  );
  route('POST', '/rooms', { body: z.object({ name: roomName, description: roomText, category: z.enum(['lounge', 'topic']) }) }, async (me, { body }) => ({ id: await council.createRoom(ctx, me, body.name, body.description, body.category) }));
  route('POST', '/proposals', { body: z.object({ name: roomName, description: roomText }) }, (me, { body }) => council.propose(ctx, me, body.name, body.description));

  /* ------------------------------------------------------- conversations */

  route('POST', '/conversations', { body: z.object({ peerId: id, note: z.string().max(400).optional() }) }, (me, { body }) => direct.requestContact(ctx, me, body.peerId, body.note));
  route('POST', '/conversations/:conv/respond', { body: z.object({ accept: z.boolean() }) }, (me, { p, body }) => direct.respond(ctx, me, p.conv!, body.accept));
  route('PATCH', '/conversations/:conv', { body: z.object({ favorite: z.boolean(), archived: z.boolean(), muted: z.boolean(), imagesAllowed: z.boolean(), askImages: z.literal(true) }).partial() }, (me, { p, body }) => direct.patchFlags(ctx, me, p.conv!, body));
  route('POST', '/conversations/:conv/read', { body: z.object({ seq: z.number().int().min(0) }) }, (me, { p, body }) => direct.markRead(ctx, me, p.conv!, body.seq));
  server.addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: media.MAX_BYTES }, (_req, body, done) => done(null, body));
  route('POST', '/conversations/:conv/media', { body: z.instanceof(Buffer) }, (me, { p, body }) => media.upload(ctx, me, p.conv!, body));
  route('GET', '/media/:media', {}, async (me, { p, reply }) => {
    const data = await media.download(ctx, me, p.media!);
    reply.header('content-type', 'image/jpeg').header('content-security-policy', "default-src 'none'").header('cache-control', 'private, no-store');
    return reply.send(data);
  });

  /* ------------------------------------------------------------- council */

  route('POST', '/reports', { body: z.object({ category: z.enum(REPORT_CATEGORIES.map((r) => r.id)), subjectId: id, messageId: id.optional(), note: z.string().max(500).optional() }) }, (me, { body }) => council.report(ctx, me, body));
  route('GET', '/council/cases', { query: z.object({ all: z.enum(['0', '1']).default('0') }) }, (me, { query }) => council.listCases(ctx, me, query.all === '1'));
  route('POST', '/council/cases/:case/transition', { body: z.object({ event: z.enum(['assign', 'start-review', 'escalate', 'reopen']) }) }, (me, { p, body }) => council.transition(ctx, me, p.case!, body.event));
  route(
    'POST',
    '/council/cases/:case/resolve',
    { body: z.object({ action: z.enum(['none', 'warn', 'remove-message', 'timeout', 'room-ban', 'restrict', 'suspend']), reason, hours: z.number().int().min(1).max(24 * 90).optional(), removeMessage: z.boolean().optional() }) },
    (me, { p, body }) => council.resolve(ctx, me, p.case!, body),
  );
  route('GET', '/council/appeals', {}, (me) => council.listAppeals(ctx, me));
  route('POST', '/council/appeals/:appeal', { body: z.object({ overturn: z.boolean(), answer: reason }) }, (me, { p, body }) => council.decideAppeal(ctx, me, p.appeal!, body.overturn, body.answer));
  route('GET', '/council/accounts', { query: z.object({ q: z.string().trim().max(20).default('') }) }, (me, { query }) => council.findAccounts(ctx, me, query.q));
  route('POST', '/council/accounts/:user/sanctions', { body: z.object({ action: z.enum(['warn', 'timeout', 'restrict', 'suspend']), reason, hours: z.number().int().min(1).max(24 * 90).optional() }) }, (me, { p, body }) => council.sanctionDirectly(ctx, me, p.user!, body.action, body.reason, body.hours));
  route('POST', '/council/sanctions/:sanction/revoke', { body: z.object({ reason }) }, (me, { p, body }) => council.revokeSanction(ctx, me, p.sanction!, body.reason));
  route('PUT', '/council/accounts/:user/role-check', { body: z.object({ on: z.boolean(), reason }) }, (me, { p, body }) => council.setRoleCheck(ctx, me, p.user!, body.on, body.reason));
  route('POST', '/council/accounts/:user/roles', { body: z.object({ role: z.enum(Object.keys(ROLE_PERMISSIONS) as Role[]), roomId: channelId.optional(), reason }) }, (me, { p, body }) => council.grantRole(ctx, me, p.user!, body.role, body.roomId, body.reason));
  route('POST', '/council/roles/:grant/revoke', { body: z.object({ reason }) }, (me, { p, body }) => council.revokeRole(ctx, me, p.grant!, body.reason));
  route('GET', '/council/invites', {}, (me) => council.listInvites(ctx, me));
  route('POST', '/council/invites', { body: z.object({ label: z.string().trim().max(60).default(''), maxUses: z.number().int().min(1).max(100).default(1), days: z.number().int().min(1).max(60).default(14) }) }, async (me, { body }) => {
    await requirePermission(db, me, 'invite.manage', { action: 'invite.create', objectType: 'invite', objectId: '*' });
    return db.tx((q) => council.createInvite(q, me, body.label, body.maxUses, body.days));
  });
  route('DELETE', '/council/invites/:invite', {}, (me, { p }) => council.revokeInvite(ctx, me, p.invite!));
  route('GET', '/council/audit', { query: z.object({ before: cursor.optional() }) }, (me, { query }) => council.listAudit(ctx, me, query.before));
  route('GET', '/council/proposals', {}, (me) => council.listProposals(ctx, me));
  route('POST', '/council/proposals/:proposal', { body: z.object({ approve: z.boolean(), category: z.enum(['lounge', 'topic']).default('topic'), answer: reason }) }, (me, { p, body }) => council.decideProposal(ctx, me, p.proposal!, body.approve, body.category, body.answer));
  route('GET', '/council/status', {}, async (me) => {
    if (!may(me, 'user.suspend')) throw forbidden();
    return metrics();
  });

  /* ----------------------------------------------------------- operation */

  const metrics = async () => {
    const m = process.memoryUsage();
    const s = await db.one(`select (select count(*) from users where status = 'active') as members, (select count(*) from cases where status <> 'resolved') as open_cases, pg_database_size(current_database()) as db_bytes`);
    return {
      version: opts.version ?? 'dev',
      uptimeSeconds: Math.round(process.uptime()),
      connections: hub.size,
      online: hub.users,
      rssMb: Math.round(m.rss / 1048576),
      heapMb: Math.round(m.heapUsed / 1048576),
      loopP99Ms: Math.round(loop.percentile(99) / 1e5) / 10,
      pool: { total: db.pool.totalCount, idle: db.pool.idleCount, waiting: db.pool.waitingCount },
      members: s!.members as number,
      openCases: s!.open_cases as number,
      dbMb: Math.round((s!.db_bytes as number) / 1048576),
      ...counters,
    };
  };
  server.get('/healthz', async (_req, reply) => (closing ? reply.code(503).send({ ok: false }) : { ok: true }));
  server.get('/readyz', async (_req, reply) => {
    try {
      await db.one('select 1');
      return { ok: true, version: opts.version ?? 'dev' };
    } catch {
      return reply.code(503).send({ ok: false, database: false });
    }
  });
  // Local monitoring only. nginx never forwards /internal, and forwarded requests are refused as well.
  server.get('/internal/metrics', async (req) => {
    if (req.headers['x-forwarded-for'] || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) throw notFound();
    return metrics();
  });

  server.setNotFoundHandler((req, reply) => {
    if (cfg.WEB_ROOT && req.method === 'GET' && !req.url.startsWith('/api')) return serveFile(cfg.WEB_ROOT, req.url, reply);
    return reply.code(404).send({ error: 'not_found', message: 'Nicht gefunden.' });
  });

  /* ------------------------------------------------------------ realtime */

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const command = z.discriminatedUnion('t', [
    z.object({ t: z.literal('sub'), c: channelId }),
    z.object({ t: z.literal('unsub'), c: channelId }),
    z.object({ t: z.literal('typing'), c: channelId, on: z.boolean() }),
    z.object({ t: z.literal('visible'), on: z.boolean() }),
    z.object({ t: z.literal('ping') }),
  ]);

  server.server.on('upgrade', (req, socket, head) => {
    const deny = (code: number, text: string) => {
      counters.rejected++;
      socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    socket.on('error', () => socket.destroy());
    if (closing || new URL(req.url ?? '/', 'http://x').pathname !== '/api/live') return deny(404, 'Not Found');
    if (!sameOrigin(req.headers.origin)) return deny(403, 'Forbidden');
    if (hub.full) return deny(503, 'Service Unavailable');
    authenticate(ctx, readCookie(req.headers.cookie, cookieName(ctx)))
      .then((me) => {
        if (!me) return deny(401, 'Unauthorized');
        if (me.actor.suspended) return deny(403, 'Forbidden');
        wss.handleUpgrade(req, socket, head, (ws) => connect(ws, me));
      })
      .catch(() => deny(503, 'Service Unavailable'));
  });

  function connect(ws: WebSocket, me: Me) {
    const conn = hub.add(ws, me.id, me.sessionId, may(me, 'report.read', { scope: { kind: 'case' } }));
    ws.on('pong', () => (conn.alive = true));
    ws.on('close', () => hub.remove(conn));
    ws.on('error', () => ws.terminate());
    ws.on('message', (data) => {
      conn.alive = true;
      if (!hub.inbound.take(me.sessionId)) return ws.close(4029, 'too fast');
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        return ws.close(4400, 'bad message');
      }
      const cmd = command.safeParse(raw);
      if (!cmd.success) return ws.close(4400, 'bad message');
      onCommand(conn, cmd.data).catch((e: Error) => log.warn({ err: e.message }, 'socket command failed'));
    });
    hub.sendTo(conn, { t: 'ready', version: opts.version ?? 'dev', at: Date.now() });
  }

  async function onCommand(conn: Conn, cmd: z.infer<typeof command>) {
    if (cmd.t === 'ping') return hub.sendTo(conn, { t: 'pong' });
    if (cmd.t === 'visible') return void (conn.visible = cmd.on);
    if (cmd.t === 'unsub') return hub.unsubscribe(conn, cmd.c);
    if (cmd.t === 'typing' && !cmd.on) return hub.setTyping(cmd.c, conn.userId, false);
    // Rights are looked up again for every step that shows or tells something.
    const row = await db.one('select s.id from sessions s where s.id = $1 and s.expires_at > now()', [conn.sessionId]);
    if (!row) return conn.ws.close(4401, 'session ended');
    const bans = await db.rows(`select kind, room_id from sanctions where user_id = $1 and revoked_at is null and (expires_at is null or expires_at > now())`, [conn.userId]);
    if (bans.some((b) => b.kind === 'suspend')) return conn.ws.close(4403, 'suspended');
    const as = { id: conn.userId, bannedRooms: new Set(bans.filter((b) => b.kind === 'room-ban').map((b) => b.room_id)) } as unknown as Me;
    let target: chat.Channel;
    try {
      target = await chat.openChannel(db, as, cmd.c);
    } catch (e) {
      if (e instanceof AppError) return hub.sendTo(conn, { t: 'refused', c: cmd.c, message: e.message });
      throw e;
    }
    if (cmd.t === 'sub') {
      if (target.room && conn.subs.size < 5) {
        if (conn.ws.readyState === conn.ws.OPEN) hub.subscribe(conn, cmd.c);
        hub.sendTo(conn, { t: 'subscribed', c: cmd.c });
      }
      return;
    }
    if (bans.some((b) => b.kind === 'timeout' || b.kind === 'restrict')) return;
    if (target.room) {
      const p = await people.get(conn.userId);
      if (p && people.visiblePresence(p) !== 'offline' && (target.room.category === 'global' || target.room.joined)) hub.setTyping(cmd.c, conn.userId, true);
    } else if (target.conv!.state === 'accepted') {
      const peer = chat.peerOf(target.conv!, conn.userId);
      if (!(await db.one('select 1 from blocks where (user_id = $1 and target_id = $2) or (user_id = $2 and target_id = $1)', [conn.userId, peer]))) hub.toUser(peer, { t: 'typing', c: cmd.c, users: [conn.userId] });
    }
  }

  /* ----------------------------------------------------------- lifecycle */

  const tidy = () => housekeeping(ctx).then((r) => log.info(r, 'housekeeping')).catch((e: Error) => log.error({ err: e.message }, 'housekeeping failed'));
  const timers = cfg.APP_ENV === 'test' ? [] : [setInterval(tidy, 3600_000), setTimeout(tidy, 30_000)];
  timers.forEach((t) => t.unref());

  return {
    server,
    ctx,
    async close() {
      if (closing) return;
      closing = true;
      timers.forEach((t) => clearTimeout(t));
      loop.disable();
      hub.shutdown();
      await server.close();
      wss.close();
      await db.close();
    },
  };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

/** Static files for development and tests. On the server nginx does this. */
function serveFile(root: string, url: string, reply: FastifyReply) {
  let path: string;
  try {
    path = normalize(decodeURIComponent(url.split('?')[0]!));
  } catch {
    return reply.code(404).send('Not found');
  }
  const file = join(root, path === '/' ? 'index.html' : path);
  if (!file.startsWith(join(root, '/')) || !existsSync(file) || !statSync(file).isFile()) return reply.code(404).send('Not found');
  return reply.header('cache-control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache').type(TYPES[extname(file)] ?? 'application/octet-stream').send(readFileSync(file));
}
