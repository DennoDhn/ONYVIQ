import fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import { INTERESTS, REACTIONS, REPORT_CATEGORIES, type Role } from '../../src/domain/types';
import { canSomewhere, ROLE_PERMISSIONS } from '../../src/domain/permissions';
import { MODULE_IDS, type ModuleId } from '../../src/domain/modules';
import { TITLE_META } from '../../src/domain/reputation';
import { GAME_IDS } from '../../src/domain/games';
import { SIGNAL_KINDS } from '../../src/domain/signal';
import * as access from './access';
import * as account from './account';
import * as areas from './areas';
import { requirePermission } from './audit';
import * as chat from './chat';
import type { Config } from './config';
import * as council from './council';
import { Keys } from './crypto';
import type { Ctx, Log } from './ctx';
import { Db } from './db';
import * as direct from './direct';
import { AppError, forbidden, invalid, notFound, unauthorized } from './errors';
import * as events from './events';
import * as games from './games';
import { housekeeping } from './housekeeping';
import { Hub, type Conn } from './hub';
import { createTransport, type Transport } from './mail';
import { Outbox } from './outbox';
import * as media from './media';
import { Modbot } from './modbot';
import * as launch from './launch';
import * as modules from './modules';
import * as monitor from './monitor';
import * as notices from './notices';
import * as passkeys from './passkeys';
import { People } from './people';
import * as privacy from './privacy';
import { Proofs, type ProofProvider } from './proofs';
import { assertEndpoint, Pusher } from './push';
import * as rooms from './rooms';
import { authenticate, may, readCookie, requestToken, setCookie, cookieName, type Me } from './session';
import * as reputation from './reputation';
import * as signal from './signal';
import { companionRoutes } from './companionRoutes';
import { extraRoutes, platformJobs } from './routes';
import { readHost } from './host';
import { count, Stats } from './stats';
import { Buckets } from './throttle';
import * as trust from './trust';

export interface App {
  server: FastifyInstance;
  ctx: Ctx;
  close(): Promise<void>;
}

const id = z.uuid();
const channelId = z.string().min(1).max(60);
/** An account or a pseudonym in a protected area. */
const person = z.string().regex(/^(a:)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
const roomKind = z.enum(['open', 'moderated', 'invite', 'private', 'protected', 'verified', 'event']);
const requires = z.array(z.enum(['email', 'adult', 'identity'])).max(3).transform((x) => [...new Set(x)]);
const key = z.string().regex(/^[a-z0-9-]{2,44}$/);
const topicKey = z.string().regex(/^t-[a-z0-9-]{2,42}$/);
const instant = z.number().int().min(0).max(8.64e12);
const reason = z.string().trim().min(8, 'Bitte begründe die Entscheidung (mindestens 8 Zeichen).').max(300);
const roomName = z.string().trim().min(3).max(40);
const roomText = z.string().trim().min(10).max(280);
const interests = z.array(z.enum(INTERESTS)).max(INTERESTS.length).transform((x) => [...new Set(x)]);
const password = z.string().max(400);
const none = z.object({}).loose();

export async function buildApp(cfg: Config, opts: { log?: Log; transport?: Transport | null; push?: ConstructorParameters<typeof Pusher>[4]; version?: string; proofs?: ProofProvider[] } = {}): Promise<App> {
  const server = fastify({
    logger: opts.log ? false : { level: cfg.LOG_LEVEL },
    logController: new LogController({ disableRequestLogging: true }),
    // Exactly one proxy (nginx) on this machine may name the client address.
    trustProxy: cfg.TRUST_PROXY ? '127.0.0.1' : false,
    bodyLimit: 64 * 1024,
    requestTimeout: 15_000,
    forceCloseConnections: true,
  });
  const lines: Log = opts.log ?? server.log;
  // Warnings are kept a while without personal data, for the export.
  const keep = (level: 'warn' | 'error') => (o: object, m?: string) => {
    monitor.remember(level, o, m);
    lines[level](o, m);
  };
  const log: Log = { info: (o, m) => lines.info(o, m), warn: keep('warn'), error: keep('error') };
  const counters = { messages: 0, errors: 0, rejected: 0, dropped: 0 };
  const db = new Db(cfg.DATABASE_URL, cfg.DB_POOL, (e) => log.warn({ err: e.message }, 'idle database connection lost'));
  const hub = new Hub({
    max: cfg.MAX_CONNECTIONS,
    maxPerUser: cfg.MAX_CONNECTIONS_PER_USER,
    counters,
    mayRead: (user, rooms) => access.mayRead(ctx, user, rooms),
    onPresence: (ids) =>
      void people
        .views(ids)
        .then((list) => hub.toAll({ t: 'people', people: list }))
        .catch((e: Error) => log.warn({ err: e.message }, 'presence update failed')),
  });
  const people = new People(db, hub.isOnline);
  const ctx: Ctx = { cfg, version: opts.version ?? 'dev', stats: new Stats(() => ctx.modules.on('insights')), db, hub, people, log, counters, modules: new modules.Modules(cfg), modbot: new Modbot(), launch: new launch.Launch(() => ctx), proofs: new Proofs(cfg, opts.proofs), areasOpen: false, challenges: new Map(), keys: new Keys(cfg.APP_SECRET), mail: new Outbox(() => ctx, opts.transport === undefined ? createTransport(cfg) : opts.transport), push: new Pusher(cfg, db, hub, people, opts.push) };

  await ctx.modules.load(db);
  await ctx.modbot.load(db);
  await ctx.launch.load();
  await launch.liftHold(db);
  await reputation.loadAwards(ctx);
  await areas.loadAreas(ctx);

  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  let closing = false;

  /* ---------------------------------------------------- request handling */

  const reads = new Buckets(15, 90);
  const writes = new Buckets(6, 40);
  const anonymous = new Buckets(4, 40);

  // What is being worked on. A restart lets it finish: otherwise a stored message would look failed to its author.
  let busy = 0;
  server.addHook('onRoute', (r) => {
    const work = r.handler;
    r.handler = async function (req, reply) {
      busy++;
      try {
        return await work.call(this, req, reply);
      } finally {
        busy--;
      }
    };
  });
  server.addHook('onRequest', async (req, reply) => {
    if (closing && req.url !== '/healthz') return reply.code(503).header('connection', 'close').send({ error: 'unavailable', message: 'Der Server startet gerade neu.' });
    busy++;
    reply.raw.once('close', () => busy--);
  });

  server.addHook('onResponse', async (req, reply) => {
    if (!req.url.startsWith('/api')) return;
    ctx.stats.http(reply.statusCode, reply.elapsedTime);
    if (reply.statusCode === 429) count(ctx, 'security.limited');
    if (reply.statusCode === 401 && req.url === '/api/login') count(ctx, 'security.login-refused');
  });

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
    void monitor.recordFault(ctx, 'server', { message: `${req.method} ${req.routeOptions.url ?? '?'}: ${err.message}`, version: opts.version }).catch(() => {});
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

  /** Module whose routes are being registered: each of them then asks whether it is still switched on. */
  let owner: ModuleId | undefined;
  function route<B extends z.ZodType = typeof none, Q extends z.ZodType = typeof none>(
    method: Method,
    url: string,
    spec: Spec<B, Q> & { evenIfLocked?: boolean; evenIfWaiting?: boolean },
    fn: (me: Me, c: Call<z.output<B>, z.output<Q>>) => unknown,
  ) {
    const module = owner;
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
        const gate = spec.evenIfLocked ? null : ctx.launch.gate(me);
        // The code is the one every version of the app knows: it asks again and learns the reason.
        if (gate === 'maintenance') throw forbidden('ONYVIQ wird gerade gewartet.', 'locked');
        if (gate === 'waiting' && !spec.evenIfWaiting) throw forbidden('Dieser Bereich öffnet mit dem Start der Community.', 'locked');
        if (module && !ctx.modules.on(module)) throw new AppError(503, 'module_off', 'Dieser Bereich ist gerade abgeschaltet.');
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
    { body: z.object({ nick: z.string().max(60), birthDate: z.string().max(10), email: z.string().max(254), password, adultConfirmed: z.boolean(), termsAccepted: z.boolean(), invite: z.string().max(40).optional(), interests: interests.default([]), region: z.object({ country: z.string().max(2), region: z.string().max(6).optional() }).optional(), newsletter: z.boolean().default(false), homepage: z.string().max(200).optional() }) },
    async ({ body, req, reply }) => {
      let token: string;
      try {
        token = await account.register(ctx, body, req.ip, req.headers['user-agent']);
      } catch (e) {
        if (e instanceof AppError) count(ctx, 'register.refused');
        throw e;
      }
      count(ctx, 'register.done');
      return start(reply, token);
    },
  );
  open('POST', '/login', { body: z.object({ email: z.string().max(254), password, code: z.string().max(30).optional() }) }, async ({ body, req, reply }) => start(reply, await account.login(ctx, body, req.ip, req.headers['user-agent'])));
  open('POST', '/password/forgot', { body: z.object({ email: z.string().max(254) }) }, ({ body, req }) => account.requestReset(ctx, body.email, req.ip));
  open('POST', '/password/reset', { body: z.object({ token: z.string().max(100), password }) }, ({ body }) => account.resetPassword(ctx, body.token, body.password));
  open('POST', '/invite', { body: z.object({ code: z.string().trim().min(1).max(40) }) }, ({ body, req }) => account.checkInvite(ctx, body.code, req.ip));
  const b64 = (max: number) => z.string().max(max).regex(/^[\w-]+$/);
  open('POST', '/passkeys/login/start', {}, () => passkeys.startLogin(ctx));
  open('POST', '/passkeys/login', { body: z.object({ id: b64(1400), clientDataJSON: b64(4000), authenticatorData: b64(4000), signature: b64(2000) }) }, async ({ body, req, reply }) => start(reply, await passkeys.login(ctx, body, req.ip, req.headers['user-agent'])));
  // Faults of the app. No sign-in needed: some happen before it. Counted without any reference to a person.
  const faults = new Buckets(0.2, 20);
  open('POST', '/faults', { body: z.object({ message: z.string().max(500), place: z.string().max(200).default(''), version: z.string().max(40).default('') }) }, async ({ body, req }) => {
    if (faults.take(req.ip)) await monitor.recordFault(ctx, 'app', body);
  });
  open('POST', '/email/confirm', { body: z.object({ token: z.string().max(100) }) }, ({ body }) => account.confirmEmailChange(ctx, body.token));
  open('POST', '/verify', { body: z.object({ token: z.string().max(100) }) }, ({ body }) => account.verifyEmail(ctx, body.token));

  /* ------------------------------------------------------------- account */

  route('GET', '/bootstrap', { evenIfLocked: true }, async (me) => {
    const b = await account.bootstrap(ctx, me);
    await ctx.stats.active(ctx, { id: me.id, createdAt: me.row.created_at, counted: b.me.prefs.statistics });
    return b;
  });
  route('POST', '/email', { evenIfWaiting: true, body: z.object({ password, email: z.string().max(254) }) }, (me, { body }) => account.requestEmailChange(ctx, me, body));
  route('POST', '/logout', { evenIfLocked: true }, async (me, { reply }) => {
    await db.run('delete from sessions where id = $1', [me.sessionId]);
    hub.closeWhere((x) => x.sessionId === me.sessionId);
    setCookie(ctx, reply, null);
  });
  route('GET', '/sessions', { evenIfWaiting: true }, async (me) => (await db.rows('select id, device, created_at, seen_at from sessions where user_id = $1 and expires_at > now() order by seen_at desc', [me.id])).map((s) => ({ id: s.id, device: s.device, createdAt: s.created_at, seenAt: s.seen_at, current: s.id === me.sessionId })));
  route('DELETE', '/sessions/:session', { evenIfWaiting: true }, async (me, { p }) => {
    await db.run('delete from sessions where id = $1 and user_id = $2', [p.session, me.id]);
    hub.closeWhere((x) => x.sessionId === p.session && x.userId === me.id);
  });
  route('POST', '/password', { evenIfWaiting: true, body: z.object({ current: password, password }) }, async (me, { body }) => {
    await account.confirmPassword(ctx, me, body.current);
    await account.setPassword(ctx, me.id, body.password, me.sessionId);
  });
  route('POST', '/verify/send', { evenIfWaiting: true }, async (me) => {
    if (!ctx.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
    if (!me.row.email_verified_at) await account.sendVerification(ctx, me.id, me.row.email);
  });
  route('POST', '/2fa/start', { evenIfWaiting: true, body: z.object({ password }) }, (me, { body }) => account.startTotp(ctx, me, body.password));
  route('POST', '/2fa/enable', { evenIfWaiting: true, body: z.object({ code: z.string().max(30) }) }, (me, { body }) => account.enableTotp(ctx, me, body.code));
  route('POST', '/2fa/disable', { evenIfWaiting: true, body: z.object({ password }) }, (me, { body }) => account.disableTotp(ctx, me, body.password));
  route('GET', '/passkeys', { evenIfWaiting: true }, (me) => passkeys.list(ctx, me));
  const label = z.string().trim().min(1).max(40);
  route('POST', '/passkeys/start', { evenIfWaiting: true, body: z.object({ password }) }, (me, { body }) => passkeys.startCreate(ctx, me, body.password));
  route('POST', '/passkeys', { evenIfWaiting: true, body: z.object({ id: b64(1400), clientDataJSON: b64(4000), authenticatorData: b64(4000), publicKey: b64(2000), algorithm: z.number().int(), label }) }, (me, { body }) => passkeys.finishCreate(ctx, me, body));
  route('PATCH', '/passkeys/:passkey', { evenIfWaiting: true, body: z.object({ label }) }, (me, { p, body }) => passkeys.rename(ctx, me, p.passkey!, body.label));
  route('POST', '/passkeys/:passkey/remove', { evenIfWaiting: true, body: z.object({ password }) }, (me, { p, body }) => passkeys.remove(ctx, me, p.passkey!, body.password));
  route('POST', '/terms', { evenIfWaiting: true }, async (me) => void (await db.run('update users set terms_version = $2, terms_accepted_at = now() where id = $1', [me.id, cfg.TERMS_VERSION])));
  route('POST', '/welcomed', {}, async (me) => void (await db.run('update profiles set welcomed_at = coalesce(welcomed_at, now()) where user_id = $1', [me.id])));
  route('GET', '/notices', { query: z.object({ before: z.coerce.number().int().min(0).optional() }) }, (me, { query }) => notices.list(ctx, me, query.before));
  route('POST', '/notices/seen', { body: z.object({ id: z.number().int().min(0), channelId }).partial() }, (me, { body }) => notices.seen(ctx, me, body));
  route('GET', '/recognition', {}, (me) => reputation.basisOf(ctx, me.id));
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
      evenIfWaiting: true,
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
  route('PATCH', '/prefs', { evenIfWaiting: true, body: z.record(z.string().max(40), z.union([z.string().max(40), z.number(), z.boolean()])) }, (me, { body }) => account.patchPrefs(ctx, me, body));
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
    people.views((await db.rows(`select p.user_id from profiles p join users u on u.id = p.user_id where u.status = 'active' and u.waiting_since is null and p.nick ilike $1 order by length(p.nick), p.nick limit 8`, [`${query.q.replace(/[\\%_]/g, '\\$&')}%`])).map((r) => r.user_id)),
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
  route('POST', '/messages', { body: z.object({ channelId, clientId: z.string().min(8).max(64), text: z.string().max(12_000), replyToId: id.optional(), mediaId: id.optional(), alias: z.boolean().optional() }) }, (me, { body }) => chat.send(ctx, me, body));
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
  const inRoom = { params: { room: channelId, person } };
  route('PUT', '/rooms/:room/member', { ...rm, body: z.object({ on: z.boolean(), accept: z.boolean().optional() }) }, (me, { p, body }) => rooms.setMember(ctx, me, p.room!, body.on, body.accept));
  route('PUT', '/rooms/:room/favorite', { ...rm, body: onOff }, (me, { p, body }) => rooms.setFavorite(ctx, me, p.room!, body.on));
  route('PUT', '/rooms/:room/notify', { ...rm, body: z.object({ notify: z.enum(['all', 'mentions', 'none']) }) }, (me, { p, body }) => rooms.setNotify(ctx, me, p.room!, body.notify));
  route('POST', '/rooms/:room/request', { ...rm, body: z.object({ note: z.string().trim().max(500).default('') }) }, (me, { p, body }) => trust.requestRoom(ctx, me, p.room!, body.note));
  route('GET', '/rooms/:room/members', rm, (me, { p }) => rooms.members(ctx, me, p.room!));
  route('POST', '/rooms/:room/invite', { ...rm, body: z.object({ userId: id }) }, (me, { p, body }) => rooms.inviteTo(ctx, me, p.room!, body.userId));
  route('POST', '/rooms/:room/members/:person/remove', { ...inRoom, body: z.object({ reason }) }, (me, { p, body }) => rooms.removeMember(ctx, me, p.room!, p.person!, body.reason));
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
        category: z.enum(['lounge', 'topic']).optional(),
        position: z.number().int().min(1).max(999).optional(),
        maxLength: z.number().int().min(50).max(2000).optional(),
        kind: roomKind.optional(),
        topicId: topicKey.optional(),
        requires: requires.optional(),
        consent: z.boolean().optional(),
        opensAt: instant.nullable().optional(),
        closesAt: instant.nullable().optional(),
        permanent: z.boolean().optional(),
        reason,
      }),
    },
    (me, { p, body: { reason: why, ...patch } }) => rooms.updateRoom(ctx, me, p.room!, patch, why),
  );
  const newRoom = z.object({ name: roomName, description: roomText, category: z.enum(['lounge', 'topic']).default('topic'), topicId: topicKey.optional(), templateId: key.optional(), kind: roomKind.optional(), opensAt: instant.optional(), closesAt: instant.optional() });
  route('POST', '/rooms', { body: newRoom }, async (me, { body }) => ({ id: await rooms.createRoom(ctx, me, body) }));
  route('POST', '/proposals', { body: z.object({ name: roomName, description: roomText, topicId: topicKey.optional(), kind: z.enum(['open', 'moderated', 'invite', 'private', 'protected', 'event']).optional() }) }, (me, { body }) => rooms.propose(ctx, me, body));
  route('GET', '/communities', {}, (me) => rooms.communities(ctx, me));
  route('PUT', '/topics/:topic/follow', { params: { topic: topicKey }, body: onOff }, (me, { p, body }) => rooms.follow(ctx, me, p.topic!, body.on));

  /* ----------------------------------------------- proofs and access */

  route('GET', '/trust', {}, (me) => trust.overview(ctx, me));
  route('POST', '/trust/proofs', { body: z.object({ kind: z.enum(['adult', 'identity']) }) }, (me, { body }) => trust.startProof(ctx, me, body.kind));
  route('POST', '/trust/proofs/:request', { body: z.object({ token: z.string().min(1).max(4000) }) }, (me, { p, body }) => trust.finishProof(ctx, me, p.request!, body.token));
  route('POST', '/trust/requests/:request/withdraw', {}, (me, { p }) => trust.withdraw(ctx, me, p.request!));
  route('POST', '/trust/decisions/:decision/complaint', { body: z.object({ text: z.string().trim().min(10).max(1000) }) }, (me, { p, body }) => trust.complain(ctx, me, p.decision!, body.text));
  const area = { params: { area: key } };
  route('GET', '/help', {}, () => areas.help(ctx));
  route('POST', '/areas/:area/apply', { ...area, body: z.object({ note: z.string().trim().max(500).default('') }) }, (me, { p, body }) => areas.apply(ctx, me, p.area!, body.note));
  route('PATCH', '/areas/:area', { ...area, body: z.object({ alias: z.string().max(60), useAlias: z.boolean(), noRequests: z.boolean(), confirm: z.literal(true) }).partial() }, (me, { p, body }) => areas.settings(ctx, me, p.area!, body));
  route('POST', '/areas/:area/leave', area, (me, { p }) => areas.leave(ctx, me, p.area!));

  route('GET', '/council/access', {}, (me) => trust.council(ctx, me));
  route('POST', '/council/access/requests/:request', { body: z.object({ approve: z.boolean(), reason, days: z.number().int().min(1).max(1095).optional() }) }, (me, { p, body }) => trust.decide(ctx, me, p.request!, body.approve, body.reason, body.days));
  route('POST', '/council/access/revoke', { body: z.object({ kind: z.enum(['proof', 'room', 'area']), userId: id, target: channelId, reason, exclude: z.boolean().default(false) }) }, (me, { body }) => trust.revoke(ctx, me, body.kind, body.userId, body.target, body.reason, body.exclude));
  route('POST', '/council/access/complaints/:decision', { body: z.object({ overturn: z.boolean(), answer: reason }) }, (me, { p, body }) => trust.decideComplaint(ctx, me, p.decision!, body.overturn, body.answer));

  route('GET', '/council/structure', {}, (me) => rooms.structure(ctx, me));
  const topicName = z.string().trim().min(3).max(40);
  const topic = z.object({ name: topicName, description: z.string().trim().max(280), parentId: topicKey, glyph: z.string().trim().min(1).max(4), hue: z.number().int().min(0).max(360), position: z.number().int().min(1).max(999), status: z.enum(['active', 'hidden']), sensitive: z.boolean(), templateId: key }).partial();
  route('POST', '/council/topics', { body: topic.extend({ name: topicName }) }, (me, { body }) => rooms.saveTopic(ctx, me, undefined, body));
  route('PATCH', '/council/topics/:topic', { params: { topic: topicKey }, body: topic }, (me, { p, body }) => rooms.saveTopic(ctx, me, p.topic, body));
  route('DELETE', '/council/topics/:topic', { params: { topic: topicKey } }, (me, { p }) => rooms.deleteTopic(ctx, me, p.topic!));
  const template = z.object({ name: topicName, description: z.string().trim().max(280).default(''), kind: roomKind, rules: z.array(z.string().trim().min(3).max(120)).max(8), consent: z.boolean(), requires, slowModeSeconds: z.number().int().min(0).max(3600), maxLength: z.number().int().min(50).max(2000) });
  route('POST', '/council/templates', { body: template }, (me, { body }) => rooms.saveTemplate(ctx, me, undefined, body));
  route('PUT', '/council/templates/:template', { params: { template: key }, body: template }, (me, { p, body }) => rooms.saveTemplate(ctx, me, p.template, body));
  route('DELETE', '/council/templates/:template', { params: { template: key } }, (me, { p }) => rooms.deleteTemplate(ctx, me, p.template!));

  route('GET', '/council/areas', {}, (me) => areas.manage(ctx, me));
  route('PATCH', '/council/areas/:area', { ...area, body: z.object({ name: z.string().trim().min(3).max(60).optional(), description: z.string().trim().max(400).optional(), admission: z.string().trim().max(1500).optional(), requires: requires.optional(), memberDays: z.number().int().min(1).max(1095).optional(), releaseNote: z.string().trim().max(400).optional(), reason }) }, (me, { p, body: { reason: why, ...patch } }) => areas.configure(ctx, me, p.area!, patch, why));
  route('POST', '/council/areas/:area/open', { ...area, body: z.object({ open: z.boolean(), reason }) }, (me, { p, body }) => areas.setOpen(ctx, me, p.area!, body.open, body.reason));
  route('PUT', '/council/help', { body: z.object({ items: z.array(z.object({ name: z.string().trim().min(3).max(80), text: z.string().trim().max(280).default(''), phone: z.string().trim().max(40).default(''), url: z.string().trim().max(300).regex(/^(https:\/\/.*)?$/, 'Bitte eine https-Adresse angeben.').default('') })).max(20) }) }, (me, { body }) => areas.saveHelp(ctx, me, body.items));

  route('GET', '/council/modules', {}, (me) => modules.list(ctx, me));
  route('PUT', '/council/modules/:module', { params: { module: z.enum(MODULE_IDS as [ModuleId, ...ModuleId[]]) }, body: z.object({ on: z.boolean(), reason }) }, (me, { p, body }) => modules.setModule(ctx, me, p.module as ModuleId, body.on, body.reason));

  /* -------------------------------------------------------------- events */

  route('GET', '/events', {}, (me) => events.upcoming(ctx, me));
  route('PUT', '/events/:event/reminder', { body: onOff }, (me, { p, body }) => events.remind(ctx, me, p.event!, body.on));
  route('GET', '/council/events', {}, (me) => events.manage(ctx, me));
  route('POST', '/council/events/:event', { body: z.object({ approve: z.boolean(), reason }) }, (me, { p, body }) => events.decide(ctx, me, p.event!, body.approve, body.reason));

  /* ------------------------------------------- modules, off by default */

  // Off in the configuration: the addresses do not exist. Switched off while running: a clear answer.
  if (cfg.FEATURE_SIGNAL) {
    owner = 'signal';
    const when = z.number().int().min(0).max(8.64e12).optional();
    const item = z.object({
      kind: z.enum(SIGNAL_KINDS),
      title: z.string().trim().min(5).max(120),
      body: z.string().trim().min(1).max(4000),
      region: z.string().max(40).optional(),
      place: z.string().trim().max(80).optional(),
      sources: z.array(z.object({ name: z.string().trim().min(1).max(80), url: z.string().max(500).regex(/^https:\/\//, 'Quellen brauchen eine https-Adresse.').optional() })).max(5).default([]),
      startsAt: when,
      expiresAt: when,
    });
    route('GET', '/signal', { query: z.object({ region: z.string().max(40).optional(), kind: z.enum(SIGNAL_KINDS).optional(), before: z.coerce.number().int().min(0).optional() }) }, (_me, { query }) => signal.feed(ctx, query));
    route('GET', '/signal/desk', {}, (me) => signal.desk(ctx, me));
    route('POST', '/signal/items', { body: item }, (me, { body }) => signal.saveDraft(ctx, me, body));
    route('PUT', '/signal/items/:item', { body: item }, (me, { p, body }) => signal.saveDraft(ctx, me, body, p.item));
    route('POST', '/signal/items/:item/step', { body: z.object({ step: z.enum(['submit', 'publish', 'return', 'correct', 'retract', 'discard']), reason: z.string().trim().max(300).optional(), body: z.string().max(4000).optional() }) }, (me, { p, body }) => signal.step(ctx, me, p.item!, body.step, body));
    route('PUT', '/signal/regions', { body: z.object({ regions: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{2,40}$/), name: z.string().trim().min(2).max(60) })).max(60) }) }, (me, { body }) => signal.saveRegions(ctx, me, body.regions));
  }
  if (cfg.FEATURE_GAMES) {
    owner = 'games';
    route('GET', '/conversations/:conv/game', {}, (me, { p }) => games.current(ctx, me, p.conv!));
    route('POST', '/conversations/:conv/game', { body: z.object({ game: z.enum(GAME_IDS) }) }, (me, { p, body }) => games.invite(ctx, me, p.conv!, body.game));
    route('POST', '/games/:match/respond', { body: z.object({ accept: z.boolean() }) }, (me, { p, body }) => games.respond(ctx, me, p.match!, body.accept));
    route('POST', '/games/:match/move', { body: z.object({ at: z.number().int().min(0).max(100), count: z.number().int().min(0).max(100) }) }, (me, { p, body }) => games.move(ctx, me, p.match!, body.at, body.count));
    route('POST', '/games/:match/leave', {}, (me, { p }) => games.leave(ctx, me, p.match!));
  }
  owner = undefined;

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

  route('POST', '/reports', { body: z.object({ category: z.enum(REPORT_CATEGORIES.map((r) => r.id)), subjectId: person.optional(), messageId: id.optional(), object: z.object({ type: z.enum(['event', 'listing', 'traffic']), id }).optional(), note: z.string().max(500).optional() }) }, (me, { body }) => council.report(ctx, me, body));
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
  route('GET', '/council/accounts', { query: z.object({ q: z.string().trim().max(20).default(''), filter: z.enum(['all', 'team', 'sanctioned', 'new']).default('all'), offset: z.coerce.number().int().min(0).max(100_000).default(0), id: z.uuid().optional() }) }, (me, { query }) => council.findAccounts(ctx, me, query.q, query.filter, query.offset, query.id));
  route('GET', '/council/accounts/:user/history', {}, (me, { p }) => council.accountHistory(ctx, me, p.user!));
  route('POST', '/council/accounts/:user/reset-2fa', { body: z.object({ reason }) }, (me, { p, body }) => council.resetSecondFactor(ctx, me, p.user!, body.reason));
  route('POST', '/council/accounts/:user/password-link', { body: z.object({ reason }) }, (me, { p, body }) => council.passwordLink(ctx, me, p.user!, body.reason));
  route('POST', '/council/accounts/:user/recognition', { body: z.object({ title: z.string().regex(/^[a-z0-9-]{2,40}$/).optional(), reason }) }, (me, { p, body }) => reputation.recognise(ctx, me, p.user!, body));
  route('POST', '/council/accounts/:user/sanctions', { body: z.object({ action: z.enum(['warn', 'timeout', 'restrict', 'suspend']), reason, hours: z.number().int().min(1).max(24 * 90).optional() }) }, (me, { p, body }) => council.sanctionDirectly(ctx, me, p.user!, body.action, body.reason, body.hours));
  route('POST', '/council/sanctions/:sanction/revoke', { body: z.object({ reason }) }, (me, { p, body }) => council.revokeSanction(ctx, me, p.sanction!, body.reason));
  route('PUT', '/council/accounts/:user/role-check', { body: z.object({ on: z.boolean(), reason }) }, (me, { p, body }) => council.setRoleCheck(ctx, me, p.user!, body.on, body.reason));
  route('POST', '/council/accounts/:user/roles', { body: z.object({ role: z.enum(Object.keys(ROLE_PERMISSIONS) as Role[]), roomId: channelId.optional(), areaId: key.optional(), reason }) }, (me, { p, body }) => council.grantRole(ctx, me, p.user!, body.role, body, body.reason));
  route('POST', '/council/roles/:grant/revoke', { body: z.object({ reason }) }, (me, { p, body }) => council.revokeRole(ctx, me, p.grant!, body.reason));
  route('GET', '/council/invites', {}, (me) => council.listInvites(ctx, me));
  route('POST', '/council/invites', { body: z.object({ label: z.string().trim().max(60).default(''), maxUses: z.number().int().min(1).max(100).default(1), days: z.number().int().min(1).max(60).default(14), email: z.string().trim().max(254).optional() }) }, async (me, { body }) => {
    await requirePermission(db, me, 'invite.manage', { action: 'invite.create', objectType: 'invite', objectId: '*' });
    if (body.email && !ctx.mail.enabled) throw new AppError(503, 'mail_off', 'Der E-Mail-Versand ist noch nicht eingerichtet.');
    // An invitation by mail is for one person.
    const code = await db.tx((q) => council.createInvite(q, me, body.label, body.email ? 1 : body.maxUses, body.days));
    if (body.email) await council.mailInvite(ctx, me, body.email, typeof code === 'string' ? code : (code as { code: string }).code, body.days);
    return code;
  });
  route('DELETE', '/council/invites/:invite', {}, (me, { p }) => council.revokeInvite(ctx, me, p.invite!));
  route('GET', '/council/audit', { query: z.object({ before: cursor.optional(), q: z.string().trim().max(60).optional(), outcome: z.enum(['success', 'denied', 'error']).optional() }) }, (me, { query }) => council.listAudit(ctx, me, query));
  route('GET', '/council/proposals', {}, (me) => rooms.listProposals(ctx, me));
  route('POST', '/council/proposals/:proposal', { body: z.object({ approve: z.boolean(), category: z.enum(['lounge', 'topic']).default('topic'), topicId: topicKey.optional(), templateId: key.optional(), kind: roomKind.optional(), closesAt: instant.optional(), answer: reason }) }, (me, { p, body }) => rooms.decideProposal(ctx, me, p.proposal!, body.approve, body, body.answer));
  route('GET', '/council/status', {}, async (me) => {
    if (!may(me, 'user.suspend')) throw forbidden();
    return { ...(await metrics()), ...(await monitor.overview(ctx)), registration: cfg.REGISTRATION, figures: await trust.figures(ctx), modules: { signal: ctx.modules.on('signal'), games: ctx.modules.on('games'), privateImages: ctx.modules.on('private-images'), mail: ctx.mail.enabled, push: ctx.push.enabled } };
  });

  const wiring = { server, ctx, open, route, module: (m: ModuleId | undefined) => void (owner = m) };
  extraRoutes(wiring);
  companionRoutes(wiring);
  owner = undefined;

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
        if (me.actor.suspended || ctx.launch.gate(me)) return deny(403, 'Forbidden');
        wss.handleUpgrade(req, socket, head, (ws) => connect(ws, me));
      })
      .catch(() => deny(503, 'Service Unavailable'));
  });

  function connect(ws: WebSocket, me: Me) {
    const conn = hub.add(ws, me.id, me.sessionId, canSomewhere(me.actor, 'report.read') || canSomewhere(me.actor, 'trust.review') || may(me, 'trust.appeal') || may(me, 'council.access'));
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
      onCommand(conn, cmd.data).catch((e: Error) => {
        log.warn({ err: e.message }, 'socket command failed');
        // An open line without its stream would stay silent for good: the app connects again and asks anew.
        if (cmd.data.t === 'sub') ws.close(1013, 'try again');
      });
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
    const as = { id: conn.userId, bannedRooms: new Set<string>(bans.filter((b) => b.kind === 'room-ban').map((b) => b.room_id)), view: access.view(ctx) };
    let target: chat.Channel;
    try {
      target = await chat.openChannel(db, as, cmd.c);
    } catch (e) {
      if (e instanceof AppError) return hub.sendTo(conn, { t: 'refused', c: cmd.c, message: e.message });
      throw e;
    }
    if (cmd.t === 'sub') {
      if (target.room && conn.subs.size < 5) {
        if (conn.ws.readyState === conn.ws.OPEN) hub.subscribe(conn, cmd.c, target.until);
        // Read after subscribing: up to here the app asks for what is missing, everything later arrives by itself.
        const { last_rev } = (await db.one('select last_rev from channels where id = $1', [cmd.c]))!;
        hub.sendTo(conn, { t: 'subscribed', c: cmd.c, rev: last_rev });
      }
      return;
    }
    if (bans.some((b) => b.kind === 'timeout' || b.kind === 'restrict')) return;
    if (target.room) {
      // Who is about to write shows who is there. Not in a protected area.
      if (target.room.area_id) return;
      const p = await people.get(conn.userId);
      if (p && people.visiblePresence(p) !== 'offline' && (target.room.category === 'global' || target.room.joined)) hub.setTyping(cmd.c, conn.userId, true);
    } else if (target.conv!.state === 'accepted') {
      const peer = chat.peerOf(target.conv!, conn.userId);
      if (!(await db.one('select 1 from blocks where (user_id = $1 and target_id = $2) or (user_id = $2 and target_id = $1)', [conn.userId, peer]))) hub.toUser(peer, { t: 'typing', c: cmd.c, users: [conn.userId] });
    }
  }

  /* ----------------------------------------------------------- lifecycle */

  const tidy = () => housekeeping(ctx).then((r) => log.info(r, 'housekeeping')).catch((e: Error) => log.error({ err: e.message }, 'housekeeping failed'));
  const remind = () => events.sendReminders(ctx).catch((e: Error) => log.warn({ err: e.message }, 'reminders failed'));
  // Five-minute samples: counts are differences, so a restart does not distort them.
  let last = { ...counters };
  const sample = async () => {
    const m = await metrics();
    const now = { ...counters };
    await monitor.saveSample(ctx, { ...m, messages: now.messages - last.messages, errors: now.errors - last.errors, dropped: now.dropped - last.dropped }, { ...(await readHost(cfg.EXPORT_DIR || '/')), ...ctx.stats.takeWindow(), dbConnections: db.pool.totalCount - db.pool.idleCount });
    last = now;
    loop.reset();
  };
  const observe = () => sample().catch((e: Error) => log.warn({ err: e.message }, 'sample failed'));
  // One clock for everything that is due each minute, and what the last run left behind.
  const jobs = platformJobs(ctx);
  count(ctx, 'server.start');
  const timers = cfg.APP_ENV === 'test' ? [] : [setInterval(jobs, 60_000), setTimeout(jobs, 5_000), setInterval(tidy, 3600_000), setTimeout(tidy, 30_000), setInterval(remind, 60_000), setInterval(observe, 300_000), setTimeout(observe, 20_000)];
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
      // Less than the ten seconds after which main.ts gives up.
      for (const end = Date.now() + 6000; busy > 0 && Date.now() < end; ) await new Promise((r) => setTimeout(r, 10));
      await ctx.mail.stop();
      await ctx.stats.flush(ctx).catch(() => {});
      if (busy > 0) log.warn({ busy }, 'requests cut by the shutdown');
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
