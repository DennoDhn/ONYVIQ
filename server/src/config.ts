import { z } from 'zod';

const bool = (d: boolean) => z.enum(['true', 'false']).default(d ? 'true' : 'false').transform((v) => v === 'true');
const int = (d: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(d);

const schema = z.object({
  /** development · test · alpha (closed) · production */
  APP_ENV: z.enum(['development', 'test', 'alpha', 'production']),
  /** Exact public origin, e.g. https://example.org. Used for origin checks and links in mails. */
  APP_ORIGIN: z.url().transform((v) => new URL(v).origin),
  HOST: z.string().default('127.0.0.1'),
  PORT: int(3000, 0, 65535),
  DATABASE_URL: z.string().min(1),
  /** Small on purpose: one process on one vCPU does not get faster with more connections. */
  DB_POOL: int(6, 1, 50),
  /** 32+ random bytes, base64 or hex. Keys for TOTP encryption and pseudonymous hashes derive from it. */
  APP_SECRET: z.string().min(40),
  TRUST_PROXY: bool(true),
  REGISTRATION: z.enum(['closed', 'invite', 'open']).default('invite'),
  /** Written release note of the legal review. Without it, open registration refuses to start. */
  PUBLIC_RELEASE_APPROVED: bool(false),
  /** Written release note for the public pre-registration: imprint, privacy and terms are final. Opened and closed in the Council. */
  PREREGISTRATION_APPROVED: bool(false),
  REQUIRE_TEAM_MFA: bool(true),
  FEATURE_PRIVATE_IMAGES: bool(false),
  FEATURE_SIGNAL: bool(false),
  FEATURE_GAMES: bool(false),
  /** Theme worlds, topics and suggestions. Without it the rooms remain a plain list. */
  FEATURE_COMMUNITIES: bool(true),
  /** Proofs of age and identity. Needs a real provider, see PROOF_PROVIDER. */
  FEATURE_TRUST: bool(false),
  FEATURE_SAFE_ZONE: bool(false),
  /** Requests to the team, also by mail. */
  FEATURE_SUPPORT: bool(true),
  /** Wishes with votes. */
  FEATURE_WISHES: bool(true),
  /** Counting without persons, see docs/INSIGHTS.md. */
  FEATURE_INSIGHTS: bool(true),
  /** Off until the wording of the consent has been checked by a lawyer. */
  FEATURE_NEWSLETTER: bool(false),
  /** ModBOT: help, protection and feedback inside the chat. Fixed rules, no model, no other service. */
  FEATURE_MODBOT: bool(true),
  /** Traffic reports by members. Off until somebody looks after them. */
  FEATURE_TRAFFIC: bool(false),
  /** Private offers and requests. Off until the terms cover it. */
  FEATURE_MARKET: bool(false),
  /** Labelled advertising, each one released by hand. Off until the legal side is settled. */
  FEATURE_ADS: bool(false),
  /** Written release note for areas with proofs or special protection (organisation, technology, law). */
  PROTECTED_AREAS_APPROVED: bool(false),
  /** Service that checks age or identity. `test` proves nothing and works in development and tests only. */
  PROOF_PROVIDER: z.string().default(''),
  /** A proof is never accepted for longer than this, whatever the provider says. */
  PROOF_MAX_DAYS: int(730, 1, 3650),
  /** Rooms without a message for this long go to the archive. 0 = never. */
  ROOM_ARCHIVE_DAYS: int(90, 0, 3650),
  MAX_CONNECTIONS: int(400, 1, 20000),
  MAX_CONNECTIONS_PER_USER: int(6, 1, 50),
  ROOM_RETENTION_DAYS: int(90, 0, 3650),
  CASE_RETENTION_DAYS: int(180, 30, 3650),
  NOTICE_RETENTION_DAYS: int(60, 7, 365),
  DELETION_GRACE_DAYS: int(7, 0, 30),
  /** Mail goes out through Resend. SMTP_URL remains as an alternative without delivery reports and without inbox. */
  RESEND_API_KEY: z.string().regex(/^(re_[\w-]{8,})?$/, 'beginnt mit re_').default(''),
  /** Signing secret of the webhook, `whsec_…`. */
  RESEND_WEBHOOK_SECRET: z.string().regex(/^(whsec_[A-Za-z0-9+/=_-]{16,})?$/, 'beginnt mit whsec_').default(''),
  RESEND_API_URL: z.url().default('https://api.resend.com'),
  SMTP_URL: z.string().default(''),
  /** `live` writes to real people. `test` sends every mail to MAIL_TEST_TO instead. */
  MAIL_MODE: z.enum(['live', 'test']).default('live'),
  MAIL_TEST_TO: z.string().default(''),
  /** Sender of account mails, e.g. `ONYVIQ <noreply@example.org>`. */
  MAIL_FROM: z.string().default(''),
  /** Domain of the mailboxes. Empty: the one of MAIL_FROM. */
  MAIL_DOMAIN: z.string().regex(/^([a-z0-9-]+(\.[a-z0-9-]+)+)?$/).default(''),
  /** What the plan allows per day. The newsletter may use at most 60 percent of it. 0 = no limit. */
  MAIL_DAILY_LIMIT: int(100, 0, 1_000_000),
  MAIL_PER_SECOND: int(2, 1, 10),
  /** Warnings about the operation go here. Empty: none. */
  OPS_MAIL_TO: z.string().default(''),
  MAIL_RETENTION_DAYS: int(365, 30, 3650),
  TICKET_RETENTION_DAYS: int(365, 30, 3650),
  METRICS_RETENTION_DAYS: int(730, 60, 3650),
  /** Smaller groups are never shown on their own. */
  INSIGHTS_MIN_GROUP: int(5, 5, 100),
  /** Packages of the Intelligence Export. Empty: the export is off. */
  EXPORT_DIR: z.string().default(''),
  EXPORT_RETENTION_DAYS: int(14, 1, 90),
  /** Written by the health check of the server (root), read by this service. */
  HOST_STATUS_FILE: z.string().default(''),
  MEDIA_DIR: z.string().default(''),
  /** Optional: serve the built web app from here (development and tests; nginx does it in production). */
  WEB_ROOT: z.string().default(''),
  ERASURE_LOG: z.string().default(''),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.string().default(''),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  IMPRINT_URL: z.string().default(''),
  PRIVACY_URL: z.string().default(''),
  TERMS_URL: z.string().default(''),
  TERMS_VERSION: z.string().default('alpha-1'),
});

export type Config = z.infer<typeof schema>;

/** Validates the environment and refuses unsafe combinations instead of starting anyway. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    // Names and rules only. Never echo values: they may be secrets.
    throw new Error(`Konfiguration ungültig: ${parsed.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join('; ')}`);
  }
  const c = parsed.data;
  const live = c.APP_ENV === 'alpha' || c.APP_ENV === 'production';
  const problems: string[] = [];
  if (live && !c.APP_ORIGIN.startsWith('https://')) problems.push('APP_ORIGIN muss mit https:// beginnen');
  if (c.APP_ENV === 'alpha' && c.REGISTRATION === 'open') problems.push('Die geschlossene Alpha erlaubt keine offene Registrierung');
  if (live && c.REGISTRATION === 'open' && !c.PUBLIC_RELEASE_APPROVED) problems.push('Offene Registrierung erst nach dokumentierter Freigabe (PUBLIC_RELEASE_APPROVED)');
  if (live && c.REGISTRATION === 'open' && (!(c.RESEND_API_KEY || c.SMTP_URL) || c.MAIL_MODE !== 'live')) problems.push('Offene Registrierung braucht E-Mail-Bestätigung (RESEND_API_KEY)');
  if (live && c.FEATURE_PRIVATE_IMAGES && !c.PUBLIC_RELEASE_APPROVED) problems.push('Private Bilder erst nach dokumentierter Freigabe (PUBLIC_RELEASE_APPROVED)');
  if (live && c.FEATURE_SIGNAL && !c.PUBLIC_RELEASE_APPROVED) problems.push('ONYVIQ Signal erst nach dokumentierter Freigabe (PUBLIC_RELEASE_APPROVED)');
  if (live && c.FEATURE_ADS && !c.PUBLIC_RELEASE_APPROVED) problems.push('Werbeanzeigen erst nach dokumentierter Freigabe (PUBLIC_RELEASE_APPROVED)');
  if (c.FEATURE_ADS && !c.FEATURE_MARKET) problems.push('FEATURE_ADS braucht FEATURE_MARKET');
  if (live && c.PROOF_PROVIDER === 'test') problems.push('PROOF_PROVIDER=test ist ein Testverfahren ohne Beweiskraft und im Betrieb nicht zulässig');
  if (live && c.FEATURE_TRUST && !c.PROTECTED_AREAS_APPROVED) problems.push('Nachweise erst nach dokumentierter Freigabe (PROTECTED_AREAS_APPROVED)');
  if (live && c.FEATURE_SAFE_ZONE && !c.PROTECTED_AREAS_APPROVED) problems.push('Die Safe Zone erst nach dokumentierter Freigabe (PROTECTED_AREAS_APPROVED)');
  if (live && !c.REQUIRE_TEAM_MFA) problems.push('Teamrollen brauchen in Alpha und Produktion eine Zwei-Faktor-Anmeldung');
  if (c.APP_ENV === 'production' && (!c.IMPRINT_URL || !c.PRIVACY_URL || !c.TERMS_URL)) problems.push('IMPRINT_URL, PRIVACY_URL und TERMS_URL fehlen');
  if (c.FEATURE_PRIVATE_IMAGES && !c.MEDIA_DIR) problems.push('MEDIA_DIR fehlt');
  if (c.RESEND_API_KEY && c.SMTP_URL) problems.push('Entweder RESEND_API_KEY oder SMTP_URL, nicht beides');
  if ((c.RESEND_API_KEY || c.SMTP_URL) && !/^([^<>\r\n]{1,60}<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.test(c.MAIL_FROM)) problems.push('MAIL_FROM fehlt oder ist keine Adresse');
  if (c.MAIL_MODE === 'test' && (c.RESEND_API_KEY || c.SMTP_URL) && !c.MAIL_TEST_TO) problems.push('MAIL_MODE=test braucht MAIL_TEST_TO');
  // A forgotten line must not mean real recipients.
  if (live && c.RESEND_API_KEY && !cleaned.MAIL_MODE) problems.push('MAIL_MODE fehlt: test oder live angeben');
  if (live && c.RESEND_API_URL !== 'https://api.resend.com') problems.push('RESEND_API_URL ist nur für Tests');
  if (c.VAPID_PUBLIC_KEY && (!c.VAPID_PRIVATE_KEY || !c.VAPID_SUBJECT)) problems.push('VAPID_PRIVATE_KEY und VAPID_SUBJECT fehlen');
  if (problems.length) throw new Error(`Konfiguration abgelehnt: ${problems.join('; ')}`);
  return c;
}

/** Domain of all own mail addresses. */
export const mailDomain = (c: Config) => c.MAIL_DOMAIN || (/@([^\s>]+)>?$/.exec(c.MAIL_FROM)?.[1] ?? '').toLowerCase();

export const secureCookies = (c: Config) => c.APP_ORIGIN.startsWith('https://');
