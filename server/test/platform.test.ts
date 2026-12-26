import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, setup, type Client } from './harness';
import { inspect } from '../src/exports';
import { groups } from '../src/insights';
import { lasting, trend } from '../src/host';
import { htmlToText } from '../src/mailText';
import { berlinDay, parseAgent, rollup } from '../src/stats';
import * as newsletterJobs from '../src/newsletter';

/**
 * Version 0.9 against a real PostgreSQL. Resend is replaced by a small stand-in that behaves like its
 * documented interface; nothing in here sends a mail to anybody.
 */

const SECRET = `whsec_${Buffer.from('synthetic-signing-secret-1234567').toString('base64')}`;
interface Sent {
  key: string;
  auth: string;
  body: { from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string; headers?: Record<string, string> };
}
function standIn() {
  const sent: Sent[] = [];
  const state = { answers: [] as { status: number; body: object; headers?: Record<string, string> }[], inbox: new Map<string, object>(), files: new Map<string, Buffer>() };
  const read = async (req: IncomingMessage) => {
    const parts: Buffer[] = [];
    for await (const x of req) parts.push(x as Buffer);
    return Buffer.concat(parts).toString();
  };
  let base = '';
  const server: Server = createServer((req, res) => {
    void (async () => {
      const json = (status: number, body: object, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
      const url = new URL(req.url!, base);
      if (req.method === 'POST' && url.pathname === '/emails') {
        const body = JSON.parse(await read(req)) as Sent['body'];
        const planned = state.answers.shift();
        if (planned) return json(planned.status, planned.body, planned.headers);
        const key = req.headers['idempotency-key'] as string;
        const i = sent.findIndex((s) => s.key === key);
        if (i < 0) sent.push({ key, auth: req.headers.authorization!, body });
        return json(200, { id: `mail-${i < 0 ? sent.length : i + 1}` });
      }
      const mail = /^\/emails\/receiving\/([\w-]+)$/.exec(url.pathname);
      if (mail) return state.inbox.has(mail[1]!) ? json(200, state.inbox.get(mail[1]!)!) : json(404, {});
      const att = /^\/emails\/receiving\/[\w-]+\/attachments\/([\w-]+)$/.exec(url.pathname);
      if (att) return json(200, { id: att[1], download_url: `${base}/files/${att[1]}` });
      const f = /^\/files\/([\w-]+)$/.exec(url.pathname);
      if (f && state.files.has(f[1]!)) return res.writeHead(200).end(state.files.get(f[1]!));
      json(404, {});
    })();
  });
  return {
    sent,
    state,
    server,
    get url() {
      return base;
    },
    listen: () => new Promise<string>((r) => server.listen(0, '127.0.0.1', () => r((base = `http://127.0.0.1:${(server.address() as { port: number }).port}`)))),
  };
}
let uuidN = 0;
const mailId = () => `00000000-0000-4000-8000-${String(++uuidN).padStart(12, '0')}`;

/** Reads a ZIP the way a program would: central directory first. */
function unzip(b: Buffer): Map<string, string> {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = b.readUInt32LE(end + 16);
  const out = new Map<string, string>();
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const [size, nameLength, offset] = [b.readUInt32LE(at + 20), b.readUInt16LE(at + 28), b.readUInt32LE(at + 42)];
    const name = b.subarray(at + 46, at + 46 + nameLength).toString();
    const start = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28);
    out.set(name, inflateRawSync(b.subarray(start, start + size)).toString());
    at += 46 + nameLength;
  }
  return out;
}

describe('Plattform 0.9', () => {
  const resend = standIn();
  let t: Awaited<ReturnType<typeof setup>>;
  let owner: Client, admin: Client, supporter: Client, privacy: Client, member: Client, other: Client;
  const hook = (type: string, data: object, o: { id?: string; at?: number; secret?: string } = {}) => {
    const raw = JSON.stringify({ type, created_at: new Date().toISOString(), data });
    const id = o.id ?? `msg_${++uuidN}`;
    const at = String(Math.floor((o.at ?? Date.now()) / 1000));
    const sig = createHmac('sha256', Buffer.from((o.secret ?? SECRET).slice(6), 'base64')).update(`${id}.${at}.${raw}`).digest('base64');
    return fetch(`http://127.0.0.1:${t.port}/api/hooks/resend`, { method: 'POST', headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': at, 'svix-signature': `v1,${sig}` }, body: raw });
  };
  const incoming = async (o: { to: string; from?: string; subject?: string; text?: string | null; html?: string; headers?: Record<string, string>; dmarc?: string; attachments?: object[] }) => {
    const id = mailId();
    resend.state.inbox.set(id, { from: o.from ?? 'Ada Beispiel <ada@example.org>', to: [o.to], cc: [], subject: o.subject ?? 'Frage', message_id: `<${id}@example.org>`, html: o.html ?? null, text: o.text === undefined ? 'Hallo, ich habe eine Frage.' : o.text, headers: o.headers ?? {}, authentication: { spf: 'pass', dkim: 'pass', dmarc: o.dmarc ?? 'pass' }, attachments: o.attachments ?? [] });
    expect((await hook('email.received', { email_id: id, to: [o.to] })).status).toBe(200);
    return id;
  };

  beforeAll(async () => {
    const url = await resend.listen();
    t = await setup({ RESEND_API_KEY: 're_synthetic_key_0001', RESEND_API_URL: url, RESEND_WEBHOOK_SECRET: SECRET, FEATURE_NEWSLETTER: 'true', MAIL_DAILY_LIMIT: '0', OPS_MAIL_TO: 'betrieb@example.org' });
    owner = await t.team('Olga', 'owner');
    admin = await t.team('Anton', 'administrator');
    supporter = await t.team('Susi', 'supporter');
    privacy = await t.team('Petra', 'privacyofficer');
    member = await t.member('Mila');
    other = await t.member('Otto');
  });
  afterAll(async () => {
    await t.stop();
    resend.server.close();
  });

  describe('Versand', () => {
    it('schickt HTML und Text mit Schlüssel gegen Doppelversand und behält den Inhalt nicht', async () => {
      const m = resend.sent.find((s) => s.body.subject.includes('bestätige deine'))!;
      expect(m.auth).toBe('Bearer re_synthetic_key_0001');
      expect(m.key).toMatch(/^onyviq\/[0-9a-f-]{36}$/);
      expect(m.body.from).toBe('ONYVIQ <noreply@onyviq.test>');
      expect(m.body.text).toContain('/#/verify/');
      expect(m.body.html).toContain('<html lang="de">');
      const [row] = await t.sql('select * from mail_outbox order by created_at limit 1');
      expect(row).toMatchObject({ status: 'sent', payload: null });
      expect(JSON.stringify(row)).not.toContain('olga@');
    });

    it('wiederholt nach Störungen, hält bei Kontingent und Schlüsselfehlern an und gibt bei falschen Daten auf', async () => {
      const post = (key: string) => t.ctx.mail.post({ key, kind: 'probe', to: `${key}@example.org`, content: { subject: key, text: 'x', html: 'x' } });
      const row = async (key: string) => (await t.sql('select status, attempts, error, next_at from mail_outbox where idem_key = $1', [key]))[0]!;
      resend.state.answers.push({ status: 503, body: { name: 'internal_server_error', message: 'x' } });
      await post('stoerung');
      expect(await row('stoerung')).toMatchObject({ status: 'queued', attempts: 1 });
      await t.sql(`update mail_outbox set next_at = now() where idem_key = 'stoerung'`);
      await t.ctx.mail.kick();
      expect(await row('stoerung')).toMatchObject({ status: 'sent', attempts: 2 });

      resend.state.answers.push({ status: 422, body: { name: 'validation_error', message: 'x' } });
      await post('unzulaessig');
      expect((await row('unzulaessig')).status).toBe('failed');

      resend.state.answers.push({ status: 429, body: { name: 'daily_quota_exceeded', message: 'x' } });
      await post('kontingent');
      expect(await row('kontingent')).toMatchObject({ status: 'queued', attempts: 0 });
      expect(t.ctx.mail.paused! - Date.now()).toBeGreaterThan(30_000);
      expect((await owner.get('council/mail/delivery')).body.figures.problem.text).toContain('daily_quota_exceeded');
      // A new process starts without the pause.
      await t.restart();
      await t.ctx.mail.kick();
      expect((await row('kontingent')).status).toBe('sent');
      // The same event twice is one mail.
      const n = resend.sent.length;
      await post('kontingent');
      expect(resend.sent.length).toBe(n);
    });

    it('nimmt nach einem Abbruch dieselbe Nachricht mit demselben Schlüssel wieder auf', async () => {
      await t.ctx.mail.post({ key: 'abbruch', kind: 'probe', to: 'abbruch@example.org', content: { subject: 'abbruch', text: 'x', html: 'x' } });
      const before = resend.sent.filter((s) => s.body.subject === 'abbruch');
      const [r] = await t.sql(`select id from mail_outbox where idem_key = 'abbruch'`);
      const sealed = t.ctx.keys.seal(JSON.stringify(before[0]!.body && { from: 'x@onyviq.test', to: 'abbruch@example.org', subject: 'abbruch', text: 'x', html: 'x' }));
      await t.sql(`update mail_outbox set status = 'sending', payload = $2, provider_id = null, next_at = now() - interval '1 minute' where id = $1`, [r!.id, sealed]);
      await t.ctx.mail.kick();
      expect((await t.sql('select status from mail_outbox where id = $1', [r!.id]))[0]!.status).toBe('sent');
      expect(resend.sent.filter((s) => s.body.subject === 'abbruch').length).toBe(1);
    });

    it('leitet im Testmodus alles an die Testadresse', async () => {
      await t.restart({ MAIL_MODE: 'test', MAIL_TEST_TO: 'delivered@resend.dev' });
      await member.post('password/forgot', { email: 'mila@example.org' });
      await expect.poll(() => resend.sent.at(-1)!.body.subject).toBe('[Test] Neues Passwort festlegen');
      expect(resend.sent.at(-1)!.body.to).toEqual(['delivered@resend.dev']);
      await t.restart({ MAIL_MODE: 'live', MAIL_TEST_TO: '' });
    });

    it('ändert die Adresse erst nach Bestätigung und warnt die alte', async () => {
      expect((await other.post('email', { password: 'falsch', email: 'neu@example.org' })).status).toBe(403);
      expect((await other.post('email', { password: PASSWORD, email: 'neu@example.org' })).status).toBe(200);
      const [confirm, warning] = resend.sent.slice(-2);
      expect(confirm!.body.to).toEqual(['neu@example.org']);
      expect(warning!.body.to[0]).toMatch(/^otto@/);
      expect((await other.get('bootstrap')).body.me.email).toMatch(/^otto@/);
      const token = /#\/email\/([\w-]+)/.exec(confirm!.body.text)![1];
      expect((await t.client().post('email/confirm', { token })).status).toBe(200);
      expect((await t.client().post('email/confirm', { token })).status).toBe(400);
      expect((await other.get('bootstrap')).body.me).toMatchObject({ email: 'neu@example.org', emailVerified: true });
      // An address that belongs to somebody else gets the same answer, but no link.
      const n = resend.sent.length;
      expect((await other.post('email', { password: PASSWORD, email: (await member.get('bootstrap')).body.me.email })).status).toBe(200);
      expect(resend.sent.length).toBe(n + 1);
    });
  });

  describe('Webhook', () => {
    it('lehnt falsche, alte und veränderte Nachrichten ab', async () => {
      expect((await hook('email.delivered', { email_id: 'x' }, { secret: `whsec_${Buffer.from('another-secret').toString('base64')}` })).status).toBe(401);
      expect((await hook('email.delivered', { email_id: 'x' }, { at: Date.now() - 10 * 60_000 })).status).toBe(401);
      expect((await fetch(`http://127.0.0.1:${t.port}/api/hooks/resend`, { method: 'POST', body: '{}' })).status).toBe(401);
      expect((await t.sql('select 1 from mail_events')).length).toBe(0);
    });

    it('verfolgt Zustellung und sperrt nach dauerhafter Abweisung', async () => {
      const send = async (to: string) => {
        await t.ctx.mail.post({ key: `spur-${to}`, kind: 'probe', to, content: { subject: 'Spur', text: 'x', html: 'x' } });
        return (await t.sql('select provider_id from mail_outbox where idem_key = $1', [`spur-${to}`]))[0]!.provider_id as string;
      };
      const status = async (to: string) => (await t.sql('select status from mail_outbox where idem_key = $1', [`spur-${to}`]))[0]!.status;
      const a = await send('gut@example.org');
      expect((await hook('email.delivered', { email_id: a }, { id: 'msg_doppelt' })).status).toBe(200);
      expect((await hook('email.bounced', { email_id: a, bounce: { type: 'Permanent' } }, { id: 'msg_doppelt' })).status).toBe(200);
      expect(await status('gut@example.org')).toBe('delivered');
      // A late report about a delay does not undo the delivery.
      await hook('email.delivery_delayed', { email_id: a });
      expect(await status('gut@example.org')).toBe('delivered');

      const b = await send('weg@example.org');
      await hook('email.bounced', { email_id: b, bounce: { type: 'Permanent', subType: 'General' } });
      expect(await status('weg@example.org')).toBe('bounced');
      const n = resend.sent.length;
      await t.ctx.mail.post({ key: 'spur-2', kind: 'probe', to: 'WEG@example.org', content: { subject: 'x', text: 'x', html: 'x' } });
      expect(resend.sent.length).toBe(n);
      expect((await t.sql(`select status from mail_outbox where idem_key = 'spur-2'`))[0]!.status).toBe('suppressed');

      const free = (c: Client, address: string) => c.post('council/mail/release-address', { address, reason: 'Postfach war voll, Person hat sich gemeldet' });
      expect((await free(supporter, 'weg@example.org')).status).toBe(403);
      expect((await free(admin, 'niemand@example.org')).status).toBe(404);
      expect((await free(admin, 'Weg@example.org')).status).toBe(200);
      await t.ctx.mail.post({ key: 'spur-3', kind: 'probe', to: 'weg@example.org', content: { subject: 'x', text: 'x', html: 'x' } });
      expect(resend.sent.length).toBe(n + 1);
      expect((await t.sql(`select object_id from audit_events where action = 'mail.release-address' and outcome <> 'denied'`)).map((r) => r.object_id)).toEqual(['w…@example.org']);
    });
  });

  describe('Postfächer', () => {
    it('zeigt jeder Rolle nur ihre Postfächer', async () => {
      const boxes = async (c: Client) => (await c.get('council/mail')).body.boxes.map((b: { id: string }) => b.id);
      expect(await boxes(privacy)).toEqual(['datenschutz']);
      expect(await boxes(supporter)).toEqual(['support']);
      expect(await boxes(admin)).not.toContain('datenschutz');
      expect(await boxes(admin)).not.toContain('security');
      expect(await boxes(owner)).toHaveLength(9);
      expect((await member.get('council/mail')).status).toBe(403);
      expect((await supporter.get('council/mail/threads?box=datenschutz')).status).toBe(403);
    });

    it('nimmt Post an, bestätigt sie, ordnet Antworten zu und beantwortet sie', async () => {
      const n = resend.sent.length;
      await incoming({ to: 'support@onyviq.test', subject: 'Anmeldung klappt nicht' });
      const receipt = resend.sent.at(-1)!;
      expect(resend.sent.length).toBe(n + 1);
      expect(receipt.body).toMatchObject({ to: ['ada@example.org'], headers: { 'Auto-Submitted': 'auto-replied' } });
      expect(receipt.body.subject).toMatch(/ONY-\d+/);
      expect(receipt.body.text).not.toContain('Anmeldung klappt nicht');
      const [thread] = (await supporter.get('council/mail/threads?box=support')).body.items;
      expect(thread).toMatchObject({ subject: 'Anmeldung klappt nicht', unread: true, ticket: expect.any(Number) });

      expect((await supporter.post(`council/mail/threads/${thread.id}/reply`, { body: 'Bitte setze dein Passwort zurück.\n\nViele Grüße' })).status).toBe(200);
      const answer = resend.sent.at(-1)!.body;
      expect(answer.reply_to).toMatch(/^support\+[a-z0-9]{16}@onyviq\.test$/);
      expect(answer.headers!['In-Reply-To']).toMatch(/@example\.org>$/);
      await incoming({ to: answer.reply_to!, subject: 'Re: Anmeldung klappt nicht', text: 'Danke, das war es.' });
      const full = (await supporter.get(`council/mail/threads/${thread.id}`)).body;
      expect(full.messages.map((m: { out: boolean }) => m.out)).toEqual([false, true, false]);
      const ticket = (await supporter.get(`council/tickets/${full.ticketId}`)).body;
      expect(ticket.entries.map((e: { kind: string }) => e.kind)).toEqual(['question', 'answer', 'question']);
      expect(ticket.status).toBe('open');
      // Only one receipt a day for the same sender.
      await incoming({ to: 'support@onyviq.test', subject: 'Noch etwas' });
      expect(resend.sent.at(-1)!.body.subject).not.toBe(receipt.body.subject);
      expect(resend.sent.filter((s) => s.body.subject.startsWith('Deine Nachricht')).length).toBe(1);
    });

    it('antwortet nie auf Automaten oder gefälschte Absender und fremde Schlüssel wirken nicht', async () => {
      const n = resend.sent.length;
      await incoming({ to: 'support@onyviq.test', from: 'auto@example.net', headers: { 'auto-submitted': 'auto-replied' } });
      await incoming({ to: 'support@onyviq.test', from: 'Bank <bank@example.com>', dmarc: 'fail', subject: 'Dringend' });
      await incoming({ to: 'support@onyviq.test', from: 'noreply@onyviq.test' });
      expect(resend.sent.length).toBe(n);
      const spam = (await supporter.get('council/mail/threads?box=support&folder=spam')).body.items;
      expect(spam.map((s: { contact: string }) => s.contact).sort()).toEqual(['bank@example.com', 'noreply@onyviq.test']);
      await incoming({ to: `support+${'a'.repeat(16)}@onyviq.test`, from: 'fremd@example.net', subject: 'Fremd' });
      expect((await supporter.get('council/mail/threads?box=support&q=Fremd')).body.items[0].contact).toBe('fremd@example.net');
      // Unknown names on the domain are dropped without fetching the content.
      await incoming({ to: 'irgendwas@onyviq.test', subject: 'Unbekannt' });
      expect((await t.sql(`select 1 from mail_messages where subject = 'Unbekannt'`)).length).toBe(0);
    });

    it('wandelt HTML in Text und lässt nur harmlose Anhänge zu', async () => {
      resend.state.files.set('ok', Buffer.from('inhalt'));
      const id = await incoming({ to: 'datenschutz@onyviq.test', from: 'eva@example.org', text: null, html: '<style>x</style><p>Guten <b>Tag</b></p><script>alert(1)</script><a href="https://boese.example/x">Bank</a><img src="https://track.example/1.gif">', attachments: [{ id: 'ok', filename: 'antrag.pdf', content_type: 'application/pdf', size: 6 }, { id: 'exe', filename: 'antrag.pdf.exe', content_type: 'application/pdf', size: 6 }] });
      const [th] = (await privacy.get('council/mail/threads')).body.items;
      const full = (await privacy.get(`council/mail/threads/${th.id}`)).body;
      expect(full.messages[0].body).toBe('Guten Tag\nBank [https://boese.example/x]');
      expect(full.confidential).toBe(true);
      const [pdf, exe] = full.messages[0].files;
      const r = await privacy.raw(`council/mail/attachments/${pdf.id}`);
      expect(r.headers.get('content-disposition')).toContain('attachment; filename="antrag.pdf"');
      expect(await r.text()).toBe('inhalt');
      expect((await privacy.raw(`council/mail/attachments/${exe.id}`)).status).toBe(403);
      expect((await admin.raw(`council/mail/attachments/${pdf.id}`)).status).toBe(404);
      expect((await admin.get(`council/mail/threads/${th.id}`)).status).toBe(404);
      const [log] = await t.sql(`select * from audit_events where action = 'mail.read' order by at desc limit 1`);
      expect(log).toMatchObject({ actor_id: privacy.id, object_id: th.id });
      expect(id).toBeTruthy();
    });

    it('hält Entwürfe, Notizen, Zuständigkeit und eigene Nachrichten', async () => {
      const d = await admin.put('council/mail/drafts', { box: 'kontakt', to: 'neu@example.net', subject: 'Hallo', body: 'Entwurf' });
      expect((await admin.get('council/mail')).body.drafts).toHaveLength(1);
      expect((await owner.get('council/mail')).body.drafts).toHaveLength(0);
      const { body } = await admin.post('council/mail/threads', { box: 'kontakt', to: 'neu@example.net', subject: 'Hallo', body: 'Text', draftId: d.body.id });
      expect((await admin.get('council/mail')).body.drafts).toHaveLength(0);
      expect((await admin.get('council/mail/threads?folder=sent&box=kontakt')).body.items).toHaveLength(1);
      expect((await admin.post(`council/mail/threads/${body.id}/note`, { body: 'Nur intern' })).status).toBe(200);
      expect((await admin.patch(`council/mail/threads/${body.id}`, { assignedTo: member.id })).status).toBe(400);
      expect((await admin.patch(`council/mail/threads/${body.id}`, { assignedTo: owner.id, folder: 'archive', status: 'done' })).status).toBe(200);
      expect((await admin.post('council/mail/threads', { box: 'noreply', to: 'neu@example.net', subject: 'Hallo', body: 'Text' })).status).toBe(409);
      expect((await admin.post('council/mail/threads', { box: 'kontakt', to: 'a@example.net\r\nBcc: b@example.net', subject: 'Hallo', body: 'Text' })).status).toBe(400);
    });
  });

  describe('Support', () => {
    it('führt eine Anfrage vom Stellen bis zum Wiederöffnen', async () => {
      const r = await member.post('tickets', { category: 'technical', subject: 'Schrift zu klein', body: 'Die Schrift ist auf dem Tablet zu klein.' });
      expect(r.status).toBe(200);
      const id = r.body.id;
      expect((await other.get(`tickets/${id}`)).status).toBe(404);
      await supporter.post(`council/tickets/${id}/note`, { body: 'interner Gedanke' });
      await supporter.post(`council/tickets/${id}/answer`, { body: 'Bitte stelle die Schriftgröße im Profil ein.', then: 'closed' });
      const seen = (await member.get(`tickets/${id}`)).body;
      expect(seen.entries).toHaveLength(2);
      expect(JSON.stringify(seen)).not.toContain('interner Gedanke');
      expect(JSON.stringify(seen)).not.toContain(supporter.id);
      expect((await member.get('notices')).body.items.some((n: { kind: string }) => n.kind === 'ticket')).toBe(true);
      await member.post(`tickets/${id}`, { body: 'Das hilft leider nicht.' });
      expect((await supporter.get(`council/tickets/${id}`)).body.status).toBe('open');
      expect((await supporter.get('council/tickets/figures')).body).toMatchObject({ reopened: 1, firstAnswerHours: expect.any(Number) });
    });

    it('hält Datenschutz und Sicherheit vom allgemeinen Support fern', async () => {
      const { body } = await member.post('tickets', { category: 'privacy', subject: 'Auskunft', body: 'Welche Daten habt ihr über mich?' });
      expect((await supporter.get(`council/tickets/${body.id}`)).status).toBe(404);
      expect((await supporter.get('council/tickets?q=Auskunft')).body.items).toHaveLength(0);
      expect((await privacy.get(`council/tickets/${body.id}`)).status).toBe(200);
      expect((await member.get('council/tickets')).status).toBe(403);
    });

    it('schickt eine Mail nur auf Wunsch und ohne Inhalt', async () => {
      const { body } = await other.post('tickets', { category: 'other', subject: 'Geheimer Betreff', body: 'Etwas Persönliches steht hier.' });
      let n = resend.sent.length;
      await supporter.post(`council/tickets/${body.id}/answer`, { body: 'Antwort eins' });
      expect(resend.sent.length).toBe(n);
      await other.patch('prefs', { mailTickets: true });
      n = resend.sent.length;
      await supporter.post(`council/tickets/${body.id}/answer`, { body: 'Antwort zwei' });
      expect(resend.sent.length).toBe(n + 1);
      expect(JSON.stringify(resend.sent.at(-1)!.body)).not.toMatch(/Antwort zwei|Geheimer/);
    });
  });

  describe('Newsletter', () => {
    it('schreibt nur nach doppelter Bestätigung, gibt zu zweit frei und lässt mit einem Tippen gehen', async () => {
      await member.put('newsletter', { topics: ['news'] });
      expect((await member.get('newsletter')).body.status).toBe('pending');
      const token = /newsletter\/confirm\/([\w-]+)/.exec(resend.sent.at(-1)!.body.text)![1];
      const draft = { subject: 'Winterausgabe', body: '# Neu\n\nMehr dazu [hier](https://onyviq.test/a).\n\n- eins\n- <b>zwei</b>', topics: ['news'] };
      const { body } = await admin.post('council/newsletter', draft);
      await admin.post(`council/newsletter/${body.id}/submit`);
      expect((await admin.post(`council/newsletter/${body.id}/release`, { approve: true })).status).toBe(403);
      let n = resend.sent.length;
      expect((await owner.post(`council/newsletter/${body.id}/release`, { approve: true })).status).toBe(200);
      // Not confirmed yet: nobody gets it.
      expect(resend.sent.length).toBe(n);
      expect((await t.client().post('newsletter/confirm', { token })).status).toBe(200);

      const second = (await admin.post('council/newsletter', { ...draft, subject: 'Zweite Ausgabe' })).body.id;
      await admin.post(`council/newsletter/${second}/submit`);
      n = resend.sent.length;
      await owner.post(`council/newsletter/${second}/release`, { approve: true });
      expect(resend.sent.length).toBe(n + 1);
      const m = resend.sent.at(-1)!.body;
      expect(m.headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(m.html).toContain('&lt;b&gt;zwei');
      expect(m.html).toContain('href="https://onyviq.test/a"');
      expect((await owner.get('council/newsletter')).body.items.find((x: { id: string }) => x.id === second)).toMatchObject({ status: 'sent', figures: { total: 1 } });
      await newsletterJobs.tick(t.ctx);
      expect(resend.sent.length).toBe(n + 1);

      const path = new URL(/<(.+)>/.exec(m.headers!['List-Unsubscribe']!)![1]!).pathname;
      const at = `http://127.0.0.1:${t.port}${path}`;
      expect((await fetch(at, { redirect: 'manual' })).status).toBe(303);
      expect((await member.get('newsletter')).body.status).toBe('active');
      expect((await fetch(at, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })).status).toBe(200);
      expect((await member.get('newsletter')).body.status).toBe('unsubscribed');
      expect((await fetch(`${at}x`, { method: 'POST' })).status).toBe(400);
      expect((await t.sql('select event from newsletter_consents order by id')).map((r) => r.event)).toEqual(['requested', 'confirmed', 'withdrawn']);
      expect((await member.get('council/newsletter')).status).toBe(403);
    });

    it('zeigt Ankündigungen in der App, ohne E-Mail', async () => {
      const n = resend.sent.length;
      expect((await admin.post('council/announcements', { title: 'Wartung', body: 'Heute Abend sind wir kurz nicht da.', audience: 'all' })).status).toBe(200);
      expect((await member.get('notices')).body.items[0]).toMatchObject({ kind: 'news' });
      expect(resend.sent.length).toBe(n);
      expect((await supporter.post('council/announcements', { title: 'Wartung', body: 'Heute Abend sind wir kurz weg.', audience: 'all' })).status).toBe(403);
    });
  });

  describe('Wünsche', () => {
    it('zeigt sie erst nach Prüfung, zählt jede Person einmal und führt zusammen', async () => {
      const a = (await member.post('wishes', { kind: 'feature', title: 'Umfragen in Räumen anbieten', body: 'Kurze Umfragen wären schön.' })).body.id;
      const b = (await other.post('wishes', { kind: 'feature', title: 'Umfragen anbieten', body: 'Bitte Umfragen einbauen.' })).body.id;
      expect((await other.get('wishes')).body).toHaveLength(0);
      expect((await other.put(`wishes/${a}/vote`, { on: true })).status).toBe(404);
      for (const x of [a, b]) await admin.post(`council/wishes/${x}`, { status: 'open' });
      expect((await member.get('wishes/similar?title=Umfragen')).body.length).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) await other.put(`wishes/${a}/vote`, { on: true });
      expect((await other.get('wishes')).body.find((w: { id: string }) => w.id === a).votes).toBe(2);
      const fresh = await t.member('Frisch', { fresh: true });
      expect((await fresh.put(`wishes/${a}/vote`, { on: true })).status).toBe(403);
      await admin.post(`council/wishes/${b}/merge`, { into: a });
      expect((await member.get('wishes')).body.map((w: { votes: number }) => w.votes)).toEqual([2]);
      expect((await admin.post(`council/wishes/${a}`, { status: 'declined' })).status).toBe(409);
      await admin.post(`council/wishes/${a}`, { status: 'planned', answer: 'Kommt im Frühjahr.' });
      expect((await other.get('wishes')).body[0]).toMatchObject({ status: 'planned', answer: 'Kommt im Frühjahr.', mine: false });
      expect((await member.post(`council/wishes/${a}`, { status: 'done' })).status).toBe(403);
    });
  });

  describe('Region, Statistik, Export', () => {
    it('behält die Region für sich und löscht sie auf Wunsch', async () => {
      expect((await member.put('region', { country: 'DE', region: 'DE-NI', postcode: '27283', city: 'Musterstraße 5' })).status).toBe(400);
      expect((await member.put('region', { country: 'DE', region: 'DE-NI', postcode: '27283', city: 'Verden' })).status).toBe(200);
      expect(JSON.stringify((await other.get(`people/${member.id}`)).body)).not.toContain('Verden');
      expect(JSON.stringify((await admin.get('council/accounts?q=Mila')).body)).not.toContain('Verden');
      // One person is not a group.
      expect(JSON.stringify((await admin.get('council/insights')).body.regions)).not.toContain('Verden');
      expect((await member.get('export')).body.region.city).toBe('Verden');
      await member.del('region');
      expect((await member.get('region')).body.region).toBeNull();
    });

    it('zählt Starts richtig, achtet Widerspruch und rechnet Tage einmal', async () => {
      const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
      const at = `http://127.0.0.1:${t.port}/api/count`;
      const go = (headers = {}) => fetch(at, { method: 'POST', headers: { origin: 'http://localhost', 'content-type': 'application/json', 'user-agent': ua, ...headers }, body: JSON.stringify({ event: 'start', screen: 'xs', touch: true, version: '0.9.0' }) });
      for (let i = 0; i < 6; i++) expect((await go()).status).toBe(200);
      await go({ 'sec-gpc': '1' });
      await rollup(t.ctx);
      await rollup(t.ctx);
      const f = (await admin.get('council/insights?days=7')).body;
      expect(f.visitors).toMatchObject({ visits: 6, guests: 6 });
      expect(f.devices.device).toEqual([{ name: 'phone', n: 6 }]);
      expect(f.devices.browser.items).toEqual([{ name: 'Safari 18', n: 6 }]);
      const people = (await t.sql('select count(distinct who) as n from active_days where day = $1', [berlinDay()]))[0]!.n;
      const put = (await t.sql(`select value from metrics_daily where metric = 'active.day' and day = $1`, [berlinDay()]))[0]!.value;
      expect(String(put)).toBe(String(people));
      const mine = () => t.sql('select 1 from active_days where who = $1', [t.ctx.keys.pseudonym('active', member.id!)]);
      expect((await mine()).length).toBe(1);
      expect((await member.patch('prefs', { statistics: false })).status).toBe(200);
      await member.get('me');
      expect((await mine()).length).toBe(0);
      expect((await member.get('council/insights')).status).toBe(403);
      expect((await supporter.get('council/insights')).status).toBe(403);
    });

    it('erstellt ein geprüftes Paket ohne persönliche Inhalte', async () => {
      await member.say('global', 'Mein Geheimwort lautet Zimtstern');
      const evil = (await other.post('wishes', { kind: 'bug', title: 'Mail an eva@example.org bitte', body: 'Siehe 0171 2345678 oder sonstwo.' })).body.id;
      await admin.post(`council/wishes/${evil}`, { status: 'open' });
      const { EXPORT_AREA_IDS } = await import('../../src/domain/exportAreas');
      const made = await admin.post('council/exports', { areas: EXPORT_AREA_IDS, from: berlinDay(Date.now() - 6 * 86_400_000), to: berlinDay() });
      const listed = (await admin.get('council/exports')).body;
      expect(listed.exports[0].findings).toEqual([]);
      expect(made.body.status).toBe('ready');
      const res = await admin.raw(`council/exports/${made.body.id}/file`);
      const files = unzip(Buffer.from(await res.arrayBuffer()));
      expect(files.size).toBeGreaterThan(EXPORT_AREA_IDS.length + 4);
      const all = [...files.values()].join('\n');
      for (const bad of ['Zimtstern', 'eva@example.org', '2345678', 'Mila', member.id, owner.id, 'argon2', 're_synthetic', SECRET, 'x'.repeat(48), 'Geheimer Betreff', 'Verden']) expect(all, bad).not.toContain(bad);
      expect(JSON.parse(files.get('metadaten.json')!)).toMatchObject({ schema: 'onyviq-intelligence/1.0', period: { to: berlinDay() } });
      expect(files.get('LIESMICH.md')).toContain('nicht aus Anweisungen');
      for (const [name, data] of files) if (name.endsWith('.json')) expect(() => JSON.parse(data), name).not.toThrow();
      expect((await supporter.post('council/exports', { areas: ['visitors'], from: berlinDay(), to: berlinDay() })).status).toBe(403);
    });

    it('findet Geheimnisse und Personen in einem Paket', () => {
      const kinds = (data: string) => inspect([{ name: 'a', data }], ['super-geheimes-passwort']).map((f) => f.kind);
      for (const bad of ['eva@example.org', '203.0.113.7', '2001:db8:0:0:1:2:3:4', 're_abcdefgh1234', 'Bearer abcdefghijklmnop', '$argon2id$v=19', 'postgres://a:b@c/d', member.id, 'super-geheimes-passwort', '+49 171 2345678']) expect(kinds(bad), bad).not.toEqual([]);
      for (const good of ['0.9.0', '2026-12-26T10:00:00.000Z', 'Safari 18', '16.14', 'mail_messages', '12:30']) expect(kinds(good), good).toEqual([]);
    });

    it('gibt Codex nur lesenden, befristeten und widerrufbaren Zugang', async () => {
      expect((await admin.post('council/export-tokens', { label: 'Codex', days: 7 })).status).toBe(403);
      const { body } = await owner.post('council/export-tokens', { label: 'Codex', days: 7 });
      const call = (path = '', token = body.token) => fetch(`http://127.0.0.1:${t.port}/api/intelligence/exports${path}`, { headers: { authorization: `Bearer ${token}` } });
      const l = (await (await call()).json()) as { exports: { id: string; sha256: string }[] };
      const f = await call(`/${l.exports[0]!.id}`);
      expect(f.headers.get('x-content-sha256')).toBe(l.exports[0]!.sha256);
      expect((await call('', `ony_${'a'.repeat(43)}`)).status).toBe(401);
      expect((await fetch(`http://127.0.0.1:${t.port}/api/council/insights`, { headers: { authorization: `Bearer ${body.token}` } })).status).toBe(401);
      expect((await t.sql(`select count(*)::int as n from audit_events where action like 'export.token-%'`))[0]!.n).toBe(2);
      // Ends with the right of the person who granted it.
      await t.sql('update role_grants set revoked_at = now() where user_id = $1', [owner.id]);
      expect((await call()).status).toBe(401);
      await t.sql('update role_grants set revoked_at = null where user_id = $1', [owner.id]);
      const [tok] = (await owner.get('council/exports')).body.tokens;
      await owner.del(`council/export-tokens/${tok.id}`);
      expect((await call()).status).toBe(401);
    });

    it('empfiehlt aus Zahlen, ohne etwas zu ändern', async () => {
      await t.sql(`insert into topic_follows (user_id, topic_id) select id, 't-kultur' from users limit 6`);
      for (let i = 0; i < 6; i++) await t.member(`Folge${i}`).then((m) => m.put('topics/t-kultur/follow', { on: true }));
      const rooms = (await t.sql('select count(*)::int as n from rooms'))[0]!.n;
      const a = (await admin.get('council/advice')).body.find((x: { id: string }) => x.id === 'room.demand:t-kultur');
      expect(a).toMatchObject({ state: 'new', because: expect.stringContaining('Mitglieder folgen') });
      await admin.post('council/advice', { id: a.id, state: 'dismissed', note: 'Später' });
      expect((await admin.get('council/advice')).body.find((x: { id: string }) => x.id === a.id).state).toBe('dismissed');
      expect((await t.sql('select count(*)::int as n from rooms'))[0]!.n).toBe(rooms);
    });

    it('löscht mit dem Konto auch alles Neue', async () => {
      const m = await t.member('Vergiss');
      await m.put('region', { country: 'AT' });
      await m.post('tickets', { category: 'other', subject: 'Weg damit', body: 'Bitte einmal alles.' });
      await m.post('onboarding', { step: 2, done: 'finished' });
      await m.get('bootstrap');
      const { eraseUser } = await import('../src/privacy');
      await eraseUser(t.ctx, m.id!);
      await t.ctx.mail.kick();
      expect(resend.sent.at(-1)!.body.subject).toBe('Dein Konto wurde gelöscht');
      for (const table of ['user_regions', 'tickets', 'onboarding', 'mail_outbox', 'newsletter_subscribers']) expect((await t.sql(`select 1 from ${table} where user_id = $1`, [m.id])).length, table).toBe(0);
      expect((await t.sql('select 1 from active_days where who = $1', [t.ctx.keys.pseudonym('active', m.id!)])).length).toBe(0);
    });

    it('zeigt den Betrieb und ändert Grenzwerte nur mit Recht', async () => {
      const o = (await admin.get('council/operation')).body;
      expect(o.now.memTotalMb).toBeGreaterThan(0);
      expect((await supporter.get('council/operation')).status).toBe(403);
      expect((await admin.put('council/operation/limits', { ...o.limits, cpuPct: 70 })).status).toBe(200);
      expect((await admin.get('council/operation')).body.limits.cpuPct).toBe(70);
    });
  });

  it('rechnet Gruppen, Dauerlast, Trends und Browser richtig', () => {
    expect(groups([{ name: 'a', n: 9 }, { name: 'b', n: 2 }], 5)).toEqual({ items: [{ name: 'a', n: 9 }], rest: null });
    expect(groups([{ name: 'a', n: 9 }, { name: 'b', n: 3 }, { name: 'c', n: 3 }], 5).rest).toBe(6);
    const row = (cpu: number) => ({ cpu_pct: cpu, mem_free_mb: 500, swap_used_mb: 0, disk_total_mb: 100, disk_free_mb: 50, p95_ms: 50, loop_p99_ms: 1, queue: 0, db_connections: 1 });
    const limits = { cpuPct: 85, memFreeMb: 80, swapUsedMb: 1024, diskPct: 85, p95Ms: 1000, loopMs: 200, queue: 100, dbPct: 80, backupHours: 36 };
    expect(lasting([10, 10, 10, 99, 10, 10].map(row), limits, 10)).toEqual([]);
    expect(lasting([90, 90, 10, 99, 90, 90].map(row), limits, 10).map((x) => x.id)).toEqual(['cpu']);
    expect(trend(Array.from({ length: 5 }, (_, x) => ({ x, y: x })))).toBeNull();
    expect(trend(Array.from({ length: 12 }, (_, x) => ({ x, y: 3 * x })))).toMatchObject({ perDay: 3, fit: 1 });
    expect(parseAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')).toEqual({ os: 'iOS 18', browser: 'Safari (App)' });
    expect(parseAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0')).toEqual({ os: 'Windows', browser: 'Edge 140' });
    expect(htmlToText('a'.repeat(10) + '<'.repeat(50_000))).toBe('a'.repeat(10));
    // A letter made to keep the server busy: two million characters, each block searched only once.
    const started = performance.now();
    expect(htmlToText('<style>a</style>x'.repeat(115_000))).toBe('x'.repeat(115_000));
    expect(htmlToText('ab<SCRIPT>1 < 2</Script >c<style>open')).toBe('abc');
    expect(performance.now() - started).toBeLessThan(3000);
    const migration = readFileSync(join(import.meta.dirname, '../migrations/004_platform.sql'), 'utf8');
    expect(migration).toContain('knows_platform');
  });
});
