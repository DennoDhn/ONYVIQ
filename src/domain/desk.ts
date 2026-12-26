import type { ExportArea } from './exportAreas';
import type { NewsletterTopic } from './newsletter';
import type { SupportCategory, TicketPriority, TicketStatus, WishKind, WishStatus } from './support';
import type { Id, PublicProfile } from './types';

/** Shapes the server sends to the Council. `server/test/shapes.ts` checks that both sides agree. */

export interface Mailbox {
  id: string;
  name: string;
  purpose: string;
  receives: boolean;
  sends: boolean;
  confidential: boolean;
  autoReply: boolean;
  autoText: string;
  signature: string;
  unread: number;
  open: number;
}
export interface MailDraft {
  id: Id;
  box: string;
  threadId?: Id;
  to: string;
  subject: string;
  body: string;
  at: number;
}
export interface MailOverview {
  domain: string;
  receiving: boolean;
  sending: boolean;
  test: boolean;
  manage: boolean;
  boxes: Mailbox[];
  drafts: MailDraft[];
}
export interface MailThread {
  id: Id;
  box: string;
  subject: string;
  contact: string;
  contactName: string;
  folder: string;
  status: string;
  assignedTo?: Id;
  unread: boolean;
  ticket?: number;
  at: number;
}
export interface MailThreadDetail extends MailThread {
  ticketId?: Id;
  confidential: boolean;
  sends: boolean;
  member?: Id;
  team: Id[];
  messages: {
    id: Id;
    out: boolean;
    sender: string;
    recipients: string[];
    subject: string;
    body: string;
    fromHtml: boolean;
    automatic: boolean;
    checks: { spf: string; dkim: string; dmarc: string } | null;
    authorId?: Id;
    delivery?: string;
    deliveryError?: string;
    at: number;
    files: { id: Id; name: string; type: string; size?: number; allowed: boolean }[];
  }[];
  notes: { id: Id; authorId?: Id; body: string; at: number }[];
  people: PublicProfile[];
}
export interface MailFigures {
  enabled: boolean;
  mode: 'live' | 'test';
  provider: string | null;
  receiving: boolean;
  paused: number | null;
  problem: { text: string; at: number } | null;
  limit: number;
  byStatus: Record<string, number>;
  byKind: { kind: string; n: number; bad: number }[];
  waiting: number;
  oldestWaiting?: number;
  suppressed: number;
}
export interface MailLogRow {
  id: Id;
  kind: string;
  stream: string;
  to: string;
  status: string;
  attempts: number;
  error: string;
  createdAt: number;
  sentAt?: number;
  updatedAt: number;
}
export interface BoxFigures {
  boxes: { id: string; name: string; received: number; sent: number; answerHours?: number }[];
}

export interface DeskTicket {
  id: Id;
  number: number;
  category: SupportCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  createdAt: number;
  updatedAt: number;
  byMail: boolean;
  userId?: Id;
  assignedTo?: Id;
}
export interface DeskTicketDetail extends DeskTicket {
  contact?: { address: string; name: string; threadId: Id };
  others: number;
  categories: SupportCategory[];
  entries: { id: number; kind: 'question' | 'answer' | 'note' | 'event'; authorId?: Id; body: string; at: number }[];
  people: PublicProfile[];
}
export interface TicketFigures {
  open: number;
  unanswered: number;
  month: number;
  reopened: number;
  firstAnswerHours?: number;
  closeHours?: number;
  categories: { category: SupportCategory; now: number; before: number }[];
  words: { word: string; n: number }[];
}

export interface DeskWish {
  id: Id;
  number: number;
  kind: WishKind;
  title: string;
  body: string;
  status: WishStatus;
  answer: string;
  votes: number;
  priority: number;
  authorId?: Id;
  createdAt: number;
  similar: { id: Id; title: string }[];
}

export interface Letter {
  subject: string;
  preheader: string;
  template: 'letter' | 'events' | 'release';
  body: string;
  topics: NewsletterTopic[];
}
export interface LetterRow extends Letter {
  id: Id;
  status: 'draft' | 'review' | 'scheduled' | 'sending' | 'sent' | 'cancelled';
  authorId?: Id;
  releasedBy?: Id;
  sendAt?: number;
  sentAt?: number;
  updatedAt: number;
  figures?: { total: number; waiting: number; sent: number; delivered: number; undeliverable: number; complained: number };
}
export interface LetterList {
  items: LetterRow[];
  canRelease: boolean;
  subscribers: { active: number; pending: number; left: number; undeliverable: number; suppressed: number; topics: Partial<Record<NewsletterTopic, number>> };
  people: PublicProfile[];
}
export interface Announcement {
  id: Id;
  title: string;
  body: string;
  audience: string;
  at: number;
}

export interface Named {
  name: string;
  n: number;
}
export interface Grouped {
  items: Named[];
  rest: number | null;
}
/** null = there are some, but fewer than the smallest group that is shown. */
export type Few = number | null;
export interface Insights {
  /** Public pre-registration, since its beginning. */
  launch: { registered: number; confirmed: number; waiting: number; founders: number };
  range: { from: string; to: string; days: number };
  minGroup: number;
  visitors: { visits: number; guests: number; members: number; day: Few; week: Few; month: Few; course: { day: string; visits: number; active: Few; fresh: Few; registered: Few; messages: number }[]; hours: number[] };
  registration: { opened: number; done: number; refused: number; returned: { day: number; base: Few; n: Few }[] };
  onboarding: Record<'started' | 's1' | 's2' | 's3' | 's4' | 'finished' | 'skipped', Few>;
  devices: { device: Named[]; os: Grouped; browser: Grouped; screen: Named[]; mode: Named[]; version: Grouped };
  app: { offers: number; installed: number; help: number; updateShown: number; updateDone: number; workerFailed: number; liveLost: number; liveFailed: number; overflow: Named[] };
  rooms: { list: { id: Id; name: string; topic?: string; ageDays: number; messages: number; before: number; writersPerDay: number; members: Few; joined: Few }[]; similar: { a: string; b: string }[] };
  topics: { list: { id: string; name: string; follows: Few; rooms: number }[]; followers: Few; interests: Grouped };
  regions: { countries: Grouped; states: Grouped; cities: Grouped };
  technical: { requests: number; p50: number | null; p95: number | null; status: Named[]; restarts: number };
}
export interface AdviceRow {
  id: string;
  area: string;
  weight: number;
  title: string;
  because: string;
  rule: string;
  state: 'new' | 'accepted' | 'dismissed' | 'done';
  note: string;
}

export interface ExportRow {
  id: Id;
  areas: ExportArea[];
  from: string;
  to: string;
  status: 'ready' | 'blocked' | 'failed' | 'deleted';
  size: number;
  sha256: string;
  findings: { file: string; kind: string; count: number }[];
  version: string;
  scheduled: boolean;
  createdAt: number;
  expiresAt: number;
}
export interface ExportList {
  enabled: boolean;
  retentionDays: number;
  grant: boolean;
  exports: ExportRow[];
  schedules: { id: Id; every: 'day' | 'week' | 'month'; areas: ExportArea[]; days: number; active: boolean; nextAt: number }[];
  tokens: { id: Id; label: string; createdAt: number; expiresAt: number; revoked: boolean; lastUsedAt?: number; uses: number }[];
}

export interface OpsLimits {
  cpuPct: number;
  memFreeMb: number;
  swapUsedMb: number;
  diskPct: number;
  p95Ms: number;
  loopMs: number;
  queue: number;
  dbPct: number;
  backupHours: number;
}
export interface OperationView {
  manage: boolean;
  now: { cpuPct?: number; load1?: number; cores: number; memTotalMb?: number; memFreeMb?: number; swapUsedMb?: number; swapTotalMb?: number; diskTotalMb?: number; diskFreeMb?: number };
  report: { at: number; failedUnits: string[]; lastBackup: number | null; restarts: number; certDays: number | null; problems: string[]; fresh: boolean } | null;
  limits: OpsLimits;
  problems: { id: string; text: string }[];
  database: { connections: number; max: number; pool: number };
  course: { at: number; cpu: number | null; memFree: number | null; memTotal: number | null; swap: number | null; rss: number; p95: number | null; requests: number | null; connections: number; dbConnections: number | null; queue: number | null; dbMb: number; diskTotal: number | null; diskFree: number | null }[];
  forecast: { database: { days: number; perDay: number | null }; disk: { days: number; perDay: number | null; daysToLimit: number | null } };
}
