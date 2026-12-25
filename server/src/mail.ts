import nodemailer from 'nodemailer';
import type { Config } from './config';

export interface Mailer {
  enabled: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
}

/** Plain text only: no tracking, no remote content. Any SMTP provider works (port 587 or 465). */
export function createMailer(c: Config): Mailer {
  if (!c.SMTP_URL) return { enabled: false, send: async () => {} };
  const t = nodemailer.createTransport(c.SMTP_URL, { from: c.MAIL_FROM });
  return {
    enabled: true,
    send: async (to, subject, text) => {
      await t.sendMail({ to, subject, text: `${text}\n\n–\nONYVIQ · Connect Beyond\n${c.APP_ORIGIN}` });
    },
  };
}
