import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { EXPORT_AREA_IDS, type ExportArea } from '../../src/domain/exportAreas';
import { LAUNCH_FEATURE_IDS, type LaunchFeatureId } from '../../src/domain/launch';
import type { ModuleId } from '../../src/domain/modules';
import { NEWSLETTER_TOPICS, type NewsletterTopic } from '../../src/domain/newsletter';
import { SUPPORT_CATEGORIES, type SupportCategory } from '../../src/domain/support';
import * as advice from './advice';
import type { Ctx } from './ctx';
import { forbidden } from './errors';
import * as exportsOf from './exports';
import * as hooks from './hooks';
import * as host from './host';
import * as insights from './insights';
import * as launch from './launch';
import * as mailroom from './mailroom';
import * as newsletter from './newsletter';
import { digest } from './digest';
import { mailFigures, mailLog, validAddress } from './outbox';
import * as personal from './personal';
import { activity } from './rooms';
import { authenticate, may, requestToken, type Me } from './session';
import * as support from './support';
import { Buckets } from './throttle';
import * as wishes from './wishes';

/** Routes of version 0.9: region, first steps, support, wishes, newsletter, mailboxes, figures, export. */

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
  params?: Record<string, z.ZodType>;
}
type None = z.ZodObject<Record<never, never>>;
export interface Wiring {
  server: FastifyInstance;
  ctx: Ctx;
  open<B extends z.ZodType = None, Q extends z.ZodType = None>(method: Method, url: string, spec: Spec<B, Q>, fn: (c: Call<z.output<B>, z.output<Q>>) => unknown): void;
  route<B extends z.ZodType = None, Q extends z.ZodType = None>(method: Method, url: string, spec: Spec<B, Q> & { evenIfLocked?: boolean; evenIfWaiting?: boolean }, fn: (me: Me, c: Call<z.output<B>, z.output<Q>>) => unknown): void;
  /** Module the following routes belong to. */
  module(m: ModuleId | undefined): void;
}

const id = z.uuid();
const category = z.enum(SUPPORT_CATEGORIES.map((x) => x.id) as [SupportCategory, ...SupportCategory[]]);
const priority = z.enum(['low', 'normal', 'high', 'urgent']);
const topics = z.array(z.enum(Object.keys(NEWSLETTER_TOPICS) as [NewsletterTopic, ...NewsletterTopic[]])).max(3).transform((x) => [...new Set(x)]);
const areas = z.array(z.enum(EXPORT_AREA_IDS as [ExportArea, ...ExportArea[]])).min(1).max(EXPORT_AREA_IDS.length).transform((x) => [...new Set(x)]);
const day = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const search = z.string().trim().max(80).optional();
const time = z.coerce.number().min(0).max(8.64e15).optional();
const boxId = z.string().regex(/^[a-z]{2,20}$/);
const optional = (max: number) => z.string().trim().max(max).optional().transform((x) => x || undefined);

const attach = (reply: FastifyReply, name: string, data: Buffer, type = 'application/octet-stream') =>
  reply
    .header('content-type', type)
    .header('content-disposition', `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`)}`)
    .header('content-security-policy', "sandbox; default-src 'none'")
    .header('cache-control', 'private, no-store')
    .send(data);

export function extraRoutes({ server, ctx, open, route, module }: Wiring) {
  /* ---------------------------------------------------- personal settings */

  route('GET', '/region', { evenIfWaiting: true }, async (me) => ({ region: await personal.region(ctx, me) }));
  route('PUT', '/region', { evenIfWaiting: true, body: z.object({ country: z.string().max(2), region: optional(6), postcode: optional(10).transform((x) => x?.toUpperCase()), city: optional(60), district: optional(60) }) }, (me, { body }) => personal.setRegion(ctx, me, body));
  route('DELETE', '/region', { evenIfWaiting: true }, (me) => personal.clearRegion(ctx, me));
  route('POST', '/onboarding', { body: z.object({ step: z.number().int().min(0).max(5), done: z.enum(['finished', 'skipped']).optional() }) }, (me, { body }) => personal.onboarding(ctx, me, body));
  route('GET', '/rooms/activity', {}, () => activity(ctx));

  const beacons = new Buckets(0.5, 20);
  open('POST', '/count', { body: z.object({ event: z.enum(personal.COUNTED), screen: z.enum(['xs', 's', 'm', 'l', 'xl']).optional(), touch: z.boolean().optional(), standalone: z.boolean().optional(), version: z.string().max(20).optional() }) }, async ({ body, req }) => {
    // Somebody who objects in the browser (Global Privacy Control) or in the settings is not counted.
    if (!ctx.modules.on('insights') || req.headers['sec-gpc'] === '1' || !beacons.take(req.ip)) return;
    const me = body.event === 'start' ? await authenticate(ctx, requestToken(ctx, req)) : null;
    if (me && (me.row.prefs as { statistics?: boolean } | null)?.statistics === false) return;
    personal.beacon(ctx, body, req.headers['user-agent'], !!me);
  });

  /* --------------------------------------------------------------- launch */

  const reason = z.string().trim().min(8, 'Bitte begründe die Entscheidung (mindestens 8 Zeichen).').max(300);
  const local = z.string().max(16);
  route('GET', '/council/launch', {}, (me) => launch.desk(ctx, me));
  route(
    'PUT',
    '/council/launch',
    {
      body: z.object({
        mode: z.enum(['alpha', 'prelaunch', 'open']).optional(),
        registration: z.boolean().optional(),
        maintenance: z.boolean().optional(),
        maintenanceText: z.string().trim().max(400).optional(),
        startsAt: local.optional(),
        countdown: z.boolean().optional(),
        campaignFrom: local.optional(),
        campaignTo: local.optional(),
        rewardsAt: local.optional(),
        limitTotal: z.number().int().min(0).max(100_000).optional(),
        limitDay: z.number().int().min(0).max(100_000).optional(),
        later: z.array(z.enum(LAUNCH_FEATURE_IDS as [LaunchFeatureId, ...LaunchFeatureId[]])).max(LAUNCH_FEATURE_IDS.length).transform((x) => [...new Set(x)]).optional(),
        reason,
      }),
    },
    (me, { body: { reason: why, ...patch } }) => launch.save(ctx, me, patch, why),
  );
  route('PUT', '/council/launch/checks/:check', { params: { check: z.enum(launch.MANUAL_CHECKS as [string, ...string[]]) }, body: z.object({ on: z.boolean(), reason }) }, (me, { p, body }) => launch.confirmCheck(ctx, me, p.check!, body.on, body.reason));
  route('POST', '/council/launch/release', { body: z.object({ n: z.number().int().min(1).max(100_000), reason }) }, (me, { body }) => launch.releaseSome(ctx, me, body.n, body.reason));
  route('GET', '/council/launch/founders', {}, (me) => launch.founders(ctx, me));
  route('PUT', '/council/launch/founders/:user', { body: z.object({ on: z.boolean(), reason }) }, (me, { p, body }) => launch.setFounding(ctx, me, p.user!, body.on, body.reason));

  /* -------------------------------------------------------------- support */

  module('support');
  const text = z.string().trim().min(10, 'Bitte beschreibe es etwas genauer.').max(5000);
  route('GET', '/tickets', { evenIfLocked: true }, (me) => support.mine(ctx, me));
  route('POST', '/tickets', { body: z.object({ category, subject: z.string().trim().min(3, 'Bitte gib einen Betreff an.').max(120), body: text }), evenIfLocked: true }, (me, { body }) => support.create(ctx, me, body));
  route('GET', '/tickets/:ticket', { evenIfLocked: true }, (me, { p }) => support.read(ctx, me, p.ticket!));
  route('POST', '/tickets/:ticket', { body: z.object({ body: z.string().trim().min(1).max(5000) }), evenIfLocked: true }, (me, { p, body }) => support.add(ctx, me, p.ticket!, body.body));
  route('POST', '/tickets/:ticket/close', {}, (me, { p }) => support.close(ctx, me, p.ticket!));
  route('GET', '/council/tickets', { query: z.object({ status: z.enum(['active', 'open', 'waiting', 'closed']).default('active'), category: category.optional(), assigned: z.enum(['me', 'nobody']).optional(), q: search, before: time }) }, (me, { query }) => support.queue(ctx, me, query));
  route('GET', '/council/tickets/figures', {}, (me) => support.figures(ctx, me));
  route('GET', '/council/tickets/:ticket', {}, (me, { p }) => support.detail(ctx, me, p.ticket!));
  route('PATCH', '/council/tickets/:ticket', { body: z.object({ status: z.enum(['open', 'waiting', 'closed']), priority, category, assignedTo: id.nullable() }).partial() }, (me, { p, body }) => support.update(ctx, me, p.ticket!, body));
  route('POST', '/council/tickets/:ticket/answer', { body: z.object({ body: z.string().trim().min(2).max(10_000), then: z.enum(['waiting', 'closed']).default('waiting') }) }, (me, { p, body }) => support.answer(ctx, me, p.ticket!, body.body, body.then));
  route('POST', '/council/tickets/:ticket/note', { body: z.object({ body: z.string().trim().min(1).max(2000) }) }, (me, { p, body }) => support.addNote(ctx, me, p.ticket!, body.body));

  /* --------------------------------------------------------------- wishes */

  module('wishes');
  const kind = z.enum(['world', 'feature', 'improvement', 'bug']);
  route('GET', '/wishes', { query: z.object({ show: z.enum(['open', 'done', 'mine']).default('open'), sort: z.enum(['votes', 'new']).default('votes') }) }, (me, { query }) => wishes.list(ctx, me, query));
  route('GET', '/wishes/similar', { query: z.object({ title: z.string().trim().min(3).max(100) }) }, (me, { query }) => wishes.similar(ctx, me, query.title));
  route('POST', '/wishes', { body: z.object({ kind, title: z.string().trim().min(5, 'Mindestens 5 Zeichen.').max(100), body: z.string().trim().min(10, 'Bitte beschreibe es etwas genauer.').max(2000) }) }, (me, { body }) => wishes.create(ctx, me, body));
  route('PUT', '/wishes/:wish/vote', { body: z.object({ on: z.boolean() }) }, (me, { p, body }) => wishes.vote(ctx, me, p.wish!, body.on));
  route('DELETE', '/wishes/:wish', {}, (me, { p }) => wishes.withdraw(ctx, me, p.wish!));
  route('GET', '/council/wishes', { query: z.object({ status: z.enum(['active', 'new', 'open', 'planned', 'progress', 'done', 'declined', 'merged']).default('active') }) }, (me, { query }) => wishes.all(ctx, me, query.status));
  route('POST', '/council/wishes/:wish', { body: z.object({ status: z.enum(['open', 'planned', 'progress', 'done', 'declined']), answer: z.string().trim().max(1000).optional(), priority: z.number().int().min(0).max(3).optional(), title: z.string().trim().min(5).max(100).optional() }) }, (me, { p, body }) => wishes.decide(ctx, me, p.wish!, body));
  route('POST', '/council/wishes/:wish/merge', { body: z.object({ into: id }) }, (me, { p, body }) => wishes.merge(ctx, me, p.wish!, body.into));

  /* ----------------------------------------------------------- newsletter */

  module('newsletter');
  const letter = z.object({ subject: z.string().trim().min(3).max(120), preheader: z.string().trim().max(160).default(''), template: z.enum(['letter', 'events', 'release']).default('letter'), body: z.string().max(20_000), topics: topics.refine((x) => x.length > 0, 'Bitte wähle mindestens ein Thema.') });
  route('GET', '/newsletter', { evenIfWaiting: true }, (me) => newsletter.mine(ctx, me));
  route('PUT', '/newsletter', { evenIfWaiting: true, body: z.object({ topics }) }, (me, { body }) => newsletter.order(ctx, me, body.topics));
  route('GET', '/council/newsletter', {}, (me) => newsletter.list(ctx, me));
  route('POST', '/council/newsletter', { body: letter }, (me, { body }) => newsletter.save(ctx, me, body));
  route('POST', '/council/newsletter/preview', { body: letter }, (me, { body }) => newsletter.preview(ctx, me, body));
  route('PUT', '/council/newsletter/:letter', { body: letter }, (me, { p, body }) => newsletter.save(ctx, me, body, p.letter));
  route('DELETE', '/council/newsletter/:letter', {}, (me, { p }) => newsletter.remove(ctx, me, p.letter!));
  route('POST', '/council/newsletter/:letter/test', {}, (me, { p }) => newsletter.test(ctx, me, p.letter!));
  route('POST', '/council/newsletter/:letter/submit', {}, (me, { p }) => newsletter.submit(ctx, me, p.letter!));
  route('POST', '/council/newsletter/:letter/release', { body: z.object({ approve: z.boolean(), sendAt: z.number().int().min(0).max(8.64e12).optional() }) }, (me, { p, body }) => newsletter.release(ctx, me, p.letter!, body));
  route('POST', '/council/newsletter/:letter/cancel', {}, (me, { p }) => newsletter.cancel(ctx, me, p.letter!));
  module(undefined);
  open('POST', '/newsletter/confirm', { body: z.object({ token: z.string().max(100) }) }, ({ body }) => newsletter.confirm(ctx, body.token));
  // Leaving works even while the module is off.
  open('POST', '/newsletter/leave', { body: z.object({ token: z.string().max(100) }) }, ({ body }) => newsletter.leaveByLink(ctx, body.token));
  route('GET', '/council/announcements', {}, (me) => newsletter.announcements(ctx, me));
  route('POST', '/council/announcements', { body: z.object({ title: z.string().trim().min(3).max(80), body: z.string().trim().min(10).max(300), audience: z.enum(['all', 'team']) }) }, (me, { body }) => newsletter.announce(ctx, me, body));

  /* ------------------------------------------------------------ mailboxes */

  const thread = { params: {} };
  route('GET', '/council/mail', {}, (me) => mailroom.overview(ctx, me));
  route('GET', '/council/mail/figures', {}, async (me) => ({ boxes: await mailroom.deskFigures(ctx, me) }));
  route('GET', '/council/mail/threads', { query: z.object({ box: boxId.optional(), folder: z.enum(['inbox', 'archive', 'spam', 'sent']).default('inbox'), status: z.enum(['open', 'waiting', 'done']).optional(), assigned: z.enum(['me', 'nobody']).optional(), q: search, before: time }) }, (me, { query }) => mailroom.threads(ctx, me, query));
  route('POST', '/council/mail/threads', { body: z.object({ box: boxId, to: z.string().max(254), subject: z.string().trim().min(1, 'Bitte gib einen Betreff an.').max(200), body: z.string().trim().min(1, 'Bitte schreibe einen Text.').max(20_000), draftId: id.optional() }) }, (me, { body }) => mailroom.compose(ctx, me, body));
  route('GET', '/council/mail/threads/:thread', thread, (me, { p }) => mailroom.thread(ctx, me, p.thread!));
  route('PATCH', '/council/mail/threads/:thread', { body: z.object({ folder: z.enum(['inbox', 'archive', 'spam']), status: z.enum(['open', 'waiting', 'done']), assignedTo: id.nullable(), unread: z.boolean() }).partial() }, (me, { p, body }) => mailroom.patchThread(ctx, me, p.thread!, body));
  route('POST', '/council/mail/threads/:thread/reply', { body: z.object({ body: z.string().trim().min(1).max(20_000) }) }, (me, { p, body }) => mailroom.reply(ctx, me, p.thread!, body.body));
  route('POST', '/council/mail/threads/:thread/note', { body: z.object({ body: z.string().trim().min(1).max(2000) }) }, (me, { p, body }) => mailroom.addNote(ctx, me, p.thread!, body.body));
  route('POST', '/council/mail/threads/:thread/ticket', {}, (me, { p }) => mailroom.makeTicket(ctx, me, p.thread!));
  route('PUT', '/council/mail/drafts', { body: z.object({ id: id.optional(), box: boxId, threadId: id.optional(), to: z.string().max(254).default(''), subject: z.string().max(300).default(''), body: z.string().max(20_000) }) }, (me, { body }) => mailroom.saveDraft(ctx, me, body));
  route('DELETE', '/council/mail/drafts/:draft', {}, (me, { p }) => mailroom.deleteDraft(ctx, me, p.draft!));
  route('GET', '/council/mail/attachments/:file', {}, async (me, { p, reply }) => {
    const a = await mailroom.attachment(ctx, me, p.file!);
    return attach(reply, a.name, a.data);
  });
  route('PATCH', '/council/mail/boxes/:box', { params: { box: boxId }, body: z.object({ name: z.string().trim().min(2).max(60), purpose: z.string().trim().max(200), autoReply: z.boolean(), autoText: z.string().max(1000), signature: z.string().max(400) }).partial() }, (me, { p, body }) => mailroom.configureBox(ctx, me, p.box!, body));
  route('GET', '/council/mail/delivery', { query: z.object({ status: z.enum(['queued', 'sending', 'sent', 'delivered', 'delayed', 'bounced', 'complained', 'suppressed', 'failed', 'cancelled']).optional() }) }, async (me, { query }) => {
    if (!may(me, 'mail.manage')) throw forbidden();
    return { figures: await mailFigures(ctx), log: await mailLog(ctx, query.status) };
  });

  route('POST', '/council/mail/release-address', { body: z.object({ address: z.string().trim().max(254).refine(validAddress, 'Bitte gib eine gültige E-Mail-Adresse ein.'), reason: z.string().trim().min(5, 'Bitte nenne einen Grund.').max(300) }) }, (me, { body }) => mailroom.releaseAddress(ctx, me, body.address, body.reason));

  /* ------------------------------------------------------ figures, export */

  module('insights');
  route('GET', '/council/insights', { query: z.object({ days: z.coerce.number().int().min(1).max(400).default(30) }) }, (me, { query }) => insights.insights(ctx, me, query.days));
  route('GET', '/council/advice', {}, (me) => advice.list(ctx, me));
  route('POST', '/council/advice', { body: z.object({ id: z.string().min(1).max(120), state: z.enum(['new', 'accepted', 'dismissed', 'done']), note: z.string().trim().max(300).default('') }) }, (me, { body }) => advice.decide(ctx, me, body.id, body));
  route('GET', '/council/exports', {}, (me) => exportsOf.list(ctx, me));
  route('POST', '/council/exports', { body: z.object({ areas, from: day, to: day }) }, (me, { body }) => exportsOf.start(ctx, me, body));
  route('GET', '/council/exports/:export/file', {}, async (me, { p, reply }) => {
    const f = await exportsOf.download(ctx, me, p.export!);
    return attach(reply.header('x-content-sha256', f.sha256), f.name, f.data, 'application/zip');
  });
  route('DELETE', '/council/exports/:export', {}, (me, { p }) => exportsOf.remove(ctx, me, p.export!));
  route('POST', '/council/export-schedules', { body: z.object({ every: z.enum(['day', 'week', 'month']), areas, days: z.number().int().min(1).max(400) }) }, (me, { body }) => exportsOf.schedule(ctx, me, body));
  route('DELETE', '/council/export-schedules/:schedule', {}, (me, { p }) => exportsOf.unschedule(ctx, me, p.schedule!));
  route('POST', '/council/export-tokens', { body: z.object({ label: z.string().trim().min(2).max(60), days: z.number().int().min(1).max(30) }) }, (me, { body }) => exportsOf.grantToken(ctx, me, body));
  route('DELETE', '/council/export-tokens/:token', {}, (me, { p }) => exportsOf.revokeToken(ctx, me, p.token!));
  module(undefined);
  open('GET', '/intelligence/exports', {}, ({ req }) => exportsOf.listByToken(ctx, req.headers.authorization));
  open('GET', '/intelligence/exports/:export', {}, async ({ req, p, reply }) => {
    const f = await exportsOf.downloadByToken(ctx, req.headers.authorization, p.export!);
    return attach(reply.header('x-content-sha256', f.sha256), f.name, f.data, 'application/zip');
  });

  /* ------------------------------------------------------------ operation */

  route('GET', '/council/operation', {}, async (me) => {
    if (!may(me, 'user.suspend') && !may(me, 'insights.read')) throw forbidden();
    return { ...(await insights.operation(ctx)), manage: may(me, 'ops.manage') };
  });
  route('PUT', '/council/operation/limits', { body: host.limitsShape }, (me, { body }) => insights.setLimits(ctx, me, body));

  /* ----------------------------------------------- called by other servers */

  // No cookies and no origin check here: the signature or the token in the address is the proof.
  void server.register(async (s) => {
    s.removeAllContentTypeParsers();
    s.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 256 * 1024 }, (_req, body, done) => done(null, body));
    const calls = new Buckets(20, 200);
    s.post('/api/hooks/resend', { bodyLimit: 256 * 1024 }, async (req, reply) => {
      if (!calls.take(req.ip)) return reply.code(429).header('retry-after', '5').send({ error: 'rate_limited' });
      return hooks.acceptHook(ctx, req.headers, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    });
    // RFC 8058: the mail program of the reader leaves the list with one POST.
    s.post<{ Params: { token: string } }>('/api/newsletter/leave/:token', async (req, reply) => {
      if (!calls.take(req.ip)) return reply.code(429).send({ error: 'rate_limited' });
      await newsletter.leaveByLink(ctx, req.params.token.slice(0, 100));
      return { ok: true };
    });
    // Opening the address only leads to the page with the button. Programs that check links must not unsubscribe anybody.
    s.get<{ Params: { token: string } }>('/api/newsletter/leave/:token', (req, reply) => reply.redirect(`${ctx.cfg.APP_ORIGIN}/#/newsletter/leave/${encodeURIComponent(req.params.token.slice(0, 100))}`, 303));
  });
}

/** Everything that is due once a minute. One failing step does not stop the others. */
export function platformJobs(ctx: Ctx): () => Promise<void> {
  let running = false;
  let n = 0;
  return async () => {
    if (running) return;
    running = true;
    n++;
    const steps: [string, () => Promise<unknown>][] = [
      ['statistics', () => ctx.stats.flush(ctx)],
      ['mail events', () => hooks.work(ctx)],
      ['newsletter', () => newsletter.tick(ctx)],
      ['launch', () => launch.tick(ctx)],
      ['mail queue', () => ctx.mail.kick()],
      ['exports', () => exportsOf.tick(ctx)],
      ...(n % 5 === 0 ? ([['operation warnings', () => host.warn(ctx)], ['digest', () => digest(ctx)]] as [string, () => Promise<unknown>][]) : []),
    ];
    for (const [name, step] of steps) await step().catch((e: Error) => ctx.log.warn({ err: e.message }, `${name} failed`));
    running = false;
  };
}
