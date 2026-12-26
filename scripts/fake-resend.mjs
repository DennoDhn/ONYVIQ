// Stand-in for Resend in the browser tests. It keeps mails in memory and sends nothing to anybody.
//   GET  /sent            what the app handed over
//   POST /arrive          plants a received mail and reports it to the app with a signed webhook
//   POST /report          delivery report, signed as well
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export const SECRET = `whsec_${Buffer.from('synthetic-signing-secret-1234567').toString('base64')}`;
let n = 0;
export function fakeResend(port, app) {
  const sent = [];
  const inbox = new Map();
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const hook = async (type, data) => {
    const raw = JSON.stringify({ type, created_at: new Date().toISOString(), data });
    const id = `msg_${randomBytes(8).toString('hex')}`;
    const at = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64')).update(`${id}.${at}.${raw}`).digest('base64');
    return (await fetch(`${app}/api/hooks/resend`, { method: 'POST', headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': at, 'svix-signature': `v1,${sig}` }, body: raw })).status;
  };
  const server = createServer(async (req, res) => {
    const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const parts = [];
    for await (const x of req) parts.push(x);
    const body = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : null;
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/sent') return json(200, sent);
    if (path === '/emails') {
      const key = req.headers['idempotency-key'];
      let mail = sent.find((s) => s.key === key);
      if (!mail) sent.push((mail = { id: uuid(), key, ...body }));
      return json(200, { id: mail.id });
    }
    if (path === '/arrive') {
      const id = uuid();
      inbox.set(id, { from: body.from, to: [body.to], cc: [], subject: body.subject, message_id: `<${id}@example.org>`, html: body.html ?? null, text: body.text ?? null, headers: {}, authentication: { spf: 'pass', dkim: 'pass', dmarc: body.dmarc ?? 'pass' }, attachments: [] });
      return json(await hook('email.received', { email_id: id, to: [body.to] }), {});
    }
    if (path === '/report') return json(await hook(body.type, { email_id: body.id, ...body.data }), {});
    const mail = inbox.get(/^\/emails\/receiving\/([\w-]+)$/.exec(path)?.[1]);
    json(mail ? 200 : 404, mail ?? {});
  });
  server.listen(port, '127.0.0.1');
  return server;
}
