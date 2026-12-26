import nodemailer from 'nodemailer';
import type { Config } from './config';

/**
 * Handing a finished mail to the provider. Everything around it (queue, repetition, delivery state)
 * is in `outbox.ts`; nothing else in the server talks to a provider.
 */
export interface OutgoingMail {
  /** The provider sends the same key only once within 24 hours. */
  key: string;
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
  kind: string;
}

export interface Transport {
  name: 'resend' | 'smtp';
  /** Returns the id of the provider, if there is one. Throws `MailRefused`. */
  deliver(m: OutgoingMail): Promise<string | undefined>;
}

export class MailRefused extends Error {
  constructor(
    message: string,
    /** `mail`: this one will never go. `later`: try again. `pause`: the provider accepts nothing at the moment. */
    readonly how: 'mail' | 'later' | 'pause',
    readonly waitMs?: number,
  ) {
    super(message);
  }
}

/** Next midnight UTC: that is when the daily quota of Resend starts anew. */
const untilMidnight = (now = Date.now()) => 86_400_000 - (now % 86_400_000) + 60_000;

export async function resendApi(c: Config, method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${c.RESEND_API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${c.RESEND_API_KEY}`, 'user-agent': 'onyviq-server', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
}

/** What an answer of Resend means for the mail. Names of the errors: resend.com/docs/api-reference/errors. */
export function judge(status: number, name: string, message: string, retryAfter: string | null): MailRefused {
  const text = `Resend ${status} ${name}: ${message}`.slice(0, 200);
  if (name === 'daily_quota_exceeded' || name === 'monthly_quota_exceeded') return new MailRefused(text, 'pause', untilMidnight());
  if (status === 429) return new MailRefused(text, 'pause', Math.min(3600, Math.max(1, Number(retryAfter) || 2)) * 1000);
  // Key missing, wrong or without the right; domain not confirmed. Every other mail would fail the same way.
  if (status === 401 || status === 403) return new MailRefused(text, 'pause', 15 * 60_000);
  // The same key is being worked on right now, or the provider has a problem.
  if (status === 409 || status >= 500 || status === 408) return new MailRefused(text, 'later');
  return new MailRefused(text, 'mail');
}

function resend(c: Config): Transport {
  return {
    name: 'resend',
    async deliver(m) {
      let res: Response;
      try {
        res = await resendApi(c, 'POST', '/emails', { from: m.from, to: [m.to], ...(m.replyTo ? { reply_to: m.replyTo } : {}), subject: m.subject, text: m.text, html: m.html, ...(m.headers ? { headers: m.headers } : {}), tags: [{ name: 'kind', value: m.kind }] }, { 'idempotency-key': m.key });
      } catch (e) {
        throw new MailRefused(`Resend nicht erreichbar: ${(e as Error).name}`, 'later');
      }
      const data = (await res.json().catch(() => ({}))) as { id?: string; name?: string; message?: string };
      if (res.ok && data.id) return data.id;
      if (res.ok) throw new MailRefused('Resend: Antwort ohne Kennung', 'later');
      throw judge(res.status, data.name ?? 'error', data.message ?? '', res.headers.get('retry-after'));
    },
  };
}

function smtp(c: Config): Transport {
  const t = nodemailer.createTransport(c.SMTP_URL);
  return {
    name: 'smtp',
    async deliver(m) {
      try {
        await t.sendMail({ from: m.from, to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, html: m.html, headers: m.headers });
        return undefined;
      } catch (e) {
        const code = (e as { responseCode?: number }).responseCode ?? 0;
        throw new MailRefused(`SMTP ${code || (e as { code?: string }).code || 'Fehler'}`, code >= 550 && code < 555 ? 'mail' : 'later');
      }
    },
  };
}

export const createTransport = (c: Config): Transport | null => (c.RESEND_API_KEY ? resend(c) : c.SMTP_URL ? smtp(c) : null);
