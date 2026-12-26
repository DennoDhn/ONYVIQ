-- Version 0.9: mail queue, mailboxes, support, newsletter, regions, wishes, statistics, exports.
-- Version 0.8.3 keeps running on this database (rollback), see the last part.

/* ------------------------------------------------------------ outgoing mail */

-- Every outgoing mail passes through here. `payload` (recipient, text, links with tokens) is encrypted
-- and disappears as soon as the mail is handed over; what stays says that something was sent, not what.
create table mail_outbox (
  id          uuid primary key default gen_random_uuid(),
  /** Same event, same key: a second request for the same mail is ignored here and at the provider. */
  idem_key    text not null unique check (char_length(idem_key) between 4 and 200),
  kind        text not null check (kind ~ '^[a-z-]{2,30}$'),
  stream      text not null check (stream in ('account', 'desk', 'newsletter')),
  priority    smallint not null default 5,
  user_id     uuid references users (id) on delete set null,
  payload     text,
  /** Keyed hash and a shortened form: enough to follow a delivery, not enough to write to somebody. */
  to_mac      bytea not null,
  to_hint     text not null,
  status      text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'delivered', 'delayed', 'bounced', 'complained', 'suppressed', 'failed', 'cancelled')),
  attempts    smallint not null default 0,
  next_at     timestamptz not null default now(),
  /** After this the mail would only confuse, e.g. a link that no longer works. */
  expires_at  timestamptz not null,
  provider_id text,
  error       text not null default '',
  newsletter_id uuid,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  updated_at  timestamptz not null default now()
);
create index mail_outbox_due_idx on mail_outbox (priority, next_at) where status in ('queued', 'sending');
create unique index mail_outbox_provider_idx on mail_outbox (provider_id) where provider_id is not null;
create index mail_outbox_age_idx on mail_outbox (created_at desc);
create index mail_outbox_newsletter_idx on mail_outbox (newsletter_id, status) where newsletter_id is not null;
create index mail_outbox_user_idx on mail_outbox (user_id) where user_id is not null;

-- Addresses that must not be written to again. Only the keyed hash is kept.
create table mail_suppressions (
  mac        bytea primary key,
  hint       text not null,
  reason     text not null check (reason in ('bounce', 'complaint', 'manual')),
  created_at timestamptz not null default now()
);

-- Signed messages from the provider. The id makes repeated deliveries harmless.
create table mail_events (
  id         text primary key check (char_length(id) <= 100),
  type       text not null check (char_length(type) <= 60),
  data       jsonb,
  received_at timestamptz not null default now(),
  attempts   smallint not null default 0,
  next_at    timestamptz not null default now(),
  done_at    timestamptz,
  error      text not null default ''
);
create index mail_events_open_idx on mail_events (next_at) where done_at is null;

alter table email_tokens drop constraint email_tokens_purpose_check;
alter table email_tokens add constraint email_tokens_purpose_check check (purpose in ('verify', 'reset', 'email'));
/** For `email`: the new address, until it is confirmed. */
alter table email_tokens add column value text;

/* --------------------------------------------------------------- mailboxes */

create table mailboxes (
  id          text primary key check (id ~ '^[a-z]{2,20}$'),
  name        text not null check (char_length(name) between 2 and 60),
  purpose     text not null default '' check (char_length(purpose) <= 200),
  /** Who may open it: one permission of the matrix. */
  permission  text not null check (permission in ('mail.general', 'mail.privacy', 'mail.security', 'mail.moderation', 'support.handle')),
  receives    boolean not null default true,
  sends       boolean not null default true,
  confidential boolean not null default false,
  auto_reply  boolean not null default false,
  auto_text   text not null default '' check (char_length(auto_text) <= 1000),
  signature   text not null default '' check (char_length(signature) <= 400),
  position    smallint not null default 100
);

create table mail_threads (
  id         uuid primary key default gen_random_uuid(),
  mailbox    text not null references mailboxes (id),
  subject    text not null check (char_length(subject) <= 300),
  /** The person outside. */
  contact    text not null check (char_length(contact) <= 254),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  folder     text not null default 'inbox' check (folder in ('inbox', 'archive', 'spam')),
  status     text not null default 'open' check (status in ('open', 'waiting', 'done')),
  assigned_to uuid references users (id) on delete set null,
  /** Part of the reply address. Without it nobody can add to a conversation of somebody else. */
  reply_key  text not null unique,
  unread     boolean not null default true,
  created_at timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  first_answer_at timestamptz
);
create index mail_threads_list_idx on mail_threads (mailbox, folder, last_at desc);
create index mail_threads_contact_idx on mail_threads (lower(contact));

create table mail_messages (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references mail_threads (id) on delete cascade,
  direction  text not null check (direction in ('in', 'out')),
  sender     text not null default '',
  recipients text[] not null default '{}',
  subject    text not null default '',
  /** Always plain text. HTML from outside is converted before it is stored and never displayed. */
  body       text not null default '',
  from_html  boolean not null default false,
  message_id text,
  provider_id text unique,
  /** What the provider found out about the sender: SPF, DKIM, DMARC. */
  checks     jsonb,
  automatic  boolean not null default false,
  author_id  uuid references users (id) on delete set null,
  outbox_id  uuid references mail_outbox (id) on delete set null,
  created_at timestamptz not null default now()
);
create index mail_messages_thread_idx on mail_messages (thread_id, created_at);
create index mail_messages_message_idx on mail_messages (message_id) where message_id is not null;
create index mail_messages_search_idx on mail_messages using gin (to_tsvector('german', subject || ' ' || body));

create table mail_attachments (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references mail_messages (id) on delete cascade,
  provider_id text not null,
  name        text not null check (char_length(name) <= 200),
  type        text not null check (char_length(type) <= 100),
  size        integer
);
create index mail_attachments_message_idx on mail_attachments (message_id);

create table mail_drafts (
  id         uuid primary key default gen_random_uuid(),
  mailbox    text not null references mailboxes (id),
  thread_id  uuid references mail_threads (id) on delete cascade,
  author_id  uuid not null references users (id) on delete cascade,
  recipient  text not null default '' check (char_length(recipient) <= 254),
  subject    text not null default '' check (char_length(subject) <= 300),
  body       text not null default '' check (char_length(body) <= 20000),
  updated_at timestamptz not null default now()
);
create unique index mail_drafts_thread_idx on mail_drafts (author_id, thread_id) where thread_id is not null;
create index mail_drafts_author_idx on mail_drafts (author_id, updated_at desc);

create table mail_notes (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references mail_threads (id) on delete cascade,
  author_id  uuid references users (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index mail_notes_thread_idx on mail_notes (thread_id);

insert into mailboxes (id, name, purpose, permission, receives, sends, confidential, auto_reply, auto_text, position) values
  ('info', 'Information', 'Allgemeine Anfragen.', 'mail.general', true, true, false, false, '', 10),
  ('kontakt', 'Kontakt', 'Kontaktadresse, etwa im Impressum.', 'mail.general', true, true, false, false, '', 20),
  ('support', 'Support', 'Hilfe zu Konto und Technik. Jede neue E-Mail wird ein Ticket.', 'support.handle', true, true, false, true, 'Deine Anfrage ist angekommen. Ein Mensch aus dem Team meldet sich bei dir. Bitte schicke uns nie Passwörter oder Codes.', 30),
  ('datenschutz', 'Datenschutz', 'Auskunft, Löschung und andere Rechte. Vertraulich.', 'mail.privacy', true, true, true, true, 'Deine Anfrage ist angekommen. Sie wird vertraulich und innerhalb der gesetzlichen Frist bearbeitet.', 40),
  ('security', 'Sicherheit', 'Meldungen von Sicherheitslücken. Vertraulich.', 'mail.security', true, true, true, true, 'Danke für deinen Hinweis. Wir prüfen ihn vertraulich und melden uns. Bitte veröffentliche Einzelheiten erst nach Rücksprache.', 50),
  ('moderation', 'Moderation', 'Meldungen und Rückfragen zu Maßnahmen von außen. Vertraulich.', 'mail.moderation', true, true, true, false, '', 60),
  ('newsletter', 'Newsletter', 'Absender des Newsletters. Antworten landen hier.', 'mail.general', true, true, false, false, '', 70),
  ('status', 'Status', 'Absender für Betriebsmeldungen.', 'mail.general', true, true, false, false, '', 80),
  ('noreply', 'Automatischer Versand', 'Absender für Kontomails. Empfängt nichts.', 'mail.general', false, false, false, false, '', 90);

/* ----------------------------------------------------------------- support */

create table tickets (
  id         uuid primary key default gen_random_uuid(),
  number     bigint generated always as identity (start with 1001) unique,
  user_id    uuid references users (id) on delete set null,
  /** Set when the request came by mail. */
  thread_id  uuid unique references mail_threads (id) on delete set null,
  category   text not null check (category in ('account', 'technical', 'rooms', 'moderation', 'privacy', 'security', 'other')),
  priority   text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status     text not null default 'open' check (status in ('open', 'waiting', 'closed')),
  subject    text not null check (char_length(subject) between 1 and 200),
  assigned_to uuid references users (id) on delete set null,
  by_mail    boolean not null default false,
  reopened   smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  first_answer_at timestamptz,
  closed_at  timestamptz
);
create index tickets_open_idx on tickets (updated_at desc) where status <> 'closed';
create index tickets_user_idx on tickets (user_id, updated_at desc);
create index tickets_age_idx on tickets (created_at);

create table ticket_entries (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references tickets (id) on delete cascade,
  kind       text not null check (kind in ('question', 'answer', 'note', 'event')),
  author_id  uuid references users (id) on delete set null,
  body       text not null check (char_length(body) <= 20000),
  created_at timestamptz not null default now()
);
create index ticket_entries_ticket_idx on ticket_entries (ticket_id, id);

/* -------------------------------------------------------------- newsletter */

create table newsletter_subscribers (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references users (id) on delete cascade,
  email        text not null check (char_length(email) <= 254),
  /** Same keyed hash as in the queue, so that a delivery report finds its subscriber. */
  mac          bytea not null unique,
  topics       text[] not null check (topics <@ array['news', 'events', 'development'] and cardinality(topics) > 0),
  status       text not null check (status in ('pending', 'active', 'unsubscribed', 'undeliverable')),
  token_hash   bytea,
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  ended_at     timestamptz
);
create index newsletter_subscribers_active_idx on newsletter_subscribers (id) where status = 'active';

-- Proof of consent. Says what was agreed to, when and how, and when it was withdrawn.
create table newsletter_consents (
  id        bigint generated always as identity primary key,
  mac       bytea not null,
  event     text not null check (event in ('requested', 'confirmed', 'changed', 'withdrawn', 'undeliverable')),
  topics    text[] not null default '{}',
  /** Version of the text that was shown. */
  wording   text not null,
  source    text not null,
  at        timestamptz not null default now()
);
create index newsletter_consents_mac_idx on newsletter_consents (mac, id);

create table newsletters (
  id          uuid primary key default gen_random_uuid(),
  subject     text not null check (char_length(subject) between 3 and 120),
  preheader   text not null default '' check (char_length(preheader) <= 160),
  template    text not null default 'letter' check (template in ('letter', 'events', 'release')),
  body        text not null check (char_length(body) <= 20000),
  topics      text[] not null check (topics <@ array['news', 'events', 'development'] and cardinality(topics) > 0),
  status      text not null default 'draft' check (status in ('draft', 'review', 'scheduled', 'sending', 'sent', 'cancelled')),
  author_id   uuid references users (id) on delete set null,
  released_by uuid references users (id) on delete set null,
  send_at     timestamptz,
  /** Last subscriber already put into the queue, so a restart continues instead of starting again. */
  cursor      uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index newsletters_due_idx on newsletters (send_at) where status in ('scheduled', 'sending');
alter table mail_outbox add constraint mail_outbox_newsletter_fk foreign key (newsletter_id) references newsletters (id) on delete set null;

create table announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 3 and 80),
  body       text not null check (char_length(body) between 10 and 300),
  audience   text not null check (audience in ('all', 'team')),
  author_id  uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);

/* ------------------------------------------------- first steps and regions */

create table onboarding (
  user_id    uuid primary key references users (id) on delete cascade,
  step       smallint not null default 0 check (step between 0 and 9),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  skipped_at timestamptz
);

-- Voluntary. Never part of a profile, never shown to anybody else, never a street address.
create table user_regions (
  user_id    uuid primary key references users (id) on delete cascade,
  country    text not null check (country ~ '^[A-Z]{2}$'),
  region     text check (region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'),
  postcode   text check (postcode ~ '^[A-Z0-9 -]{3,10}$'),
  city       text check (char_length(city) between 2 and 60),
  district   text check (char_length(district) between 2 and 60),
  updated_at timestamptz not null default now()
);

-- More of the topics people can follow. They stay without a room until enough people want one.
insert into topics (parent_id, id, name, position, sensitive, hue, glyph, template_id)
select p.id, v.id, v.name, v.position, false, p.hue, p.glyph, p.template_id
  from (values
    ('t-treffpunkt', 't-freundschaften', 'Freundschaften', 1),
    ('t-treffpunkt', 't-kennenlernen', 'Neu hier', 2),
    ('t-beruf', 't-wissen', 'Wissen und Lernen', 6),
    ('t-freizeit', 't-kultur', 'Kultur', 9),
    ('t-regional', 't-berlin', 'Berlin', 7),
    ('t-regional', 't-brandenburg', 'Brandenburg', 8),
    ('t-regional', 't-nordrhein-westfalen', 'Nordrhein-Westfalen', 9),
    ('t-regional', 't-hessen', 'Hessen', 10),
    ('t-regional', 't-rheinland-pfalz', 'Rheinland-Pfalz', 11),
    ('t-regional', 't-saarland', 'Saarland', 12),
    ('t-regional', 't-baden-wuerttemberg', 'Baden-Württemberg', 13),
    ('t-regional', 't-bayern', 'Bayern', 14),
    ('t-regional', 't-sachsen', 'Sachsen', 15),
    ('t-regional', 't-sachsen-anhalt', 'Sachsen-Anhalt', 16),
    ('t-regional', 't-thueringen', 'Thüringen', 17),
    ('t-regional', 't-oesterreich', 'Österreich', 18),
    ('t-regional', 't-schweiz', 'Schweiz', 19)
  ) as v (parent, id, name, position)
  join topics p on p.id = v.parent
on conflict (id) do nothing;

/* ------------------------------------------------------------------ wishes */

create table wishes (
  id         uuid primary key default gen_random_uuid(),
  number     bigint generated always as identity unique,
  user_id    uuid references users (id) on delete set null,
  kind       text not null check (kind in ('world', 'feature', 'improvement', 'bug')),
  title      text not null check (char_length(title) between 5 and 100),
  body       text not null check (char_length(body) <= 2000),
  /** `new` is visible to its author and the team only. */
  status     text not null default 'new' check (status in ('new', 'open', 'planned', 'progress', 'done', 'declined', 'merged')),
  priority   smallint not null default 0 check (priority between 0 and 3),
  answer     text not null default '' check (char_length(answer) <= 1000),
  merged_into uuid references wishes (id) on delete set null,
  handled_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wishes_list_idx on wishes (status, updated_at desc);
create index wishes_user_idx on wishes (user_id);

create table wish_votes (
  wish_id    uuid not null references wishes (id) on delete cascade,
  user_id    uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (wish_id, user_id)
);
create index wish_votes_user_idx on wish_votes (user_id);

/* -------------------------------------------------------------- statistics */

-- Counted per day. No person, no address, no device id.
create table metrics_daily (
  day    date not null,
  metric text not null check (char_length(metric) <= 40),
  dim    text not null default '' check (char_length(dim) <= 60),
  value  bigint not null,
  primary key (day, metric, dim)
);
create index metrics_daily_metric_idx on metrics_daily (metric, day);

-- Who was there on which day, as a keyed hash, for 35 days. Needed to count people once per week and
-- month; removed with the account.
create table active_days (
  day  date not null,
  who  bytea not null,
  /** Days since registration, so that returning members can be counted without looking anybody up. */
  age  integer not null,
  primary key (day, who)
);

alter table ops_samples
  add column cpu_pct real, add column load1 real, add column mem_total_mb integer, add column mem_free_mb integer,
  add column swap_used_mb integer, add column disk_total_mb integer, add column disk_free_mb integer,
  add column p95_ms integer, add column requests integer, add column db_connections integer, add column queue integer;

create table recommendations (
  id         text primary key check (char_length(id) <= 120),
  state      text not null check (state in ('accepted', 'dismissed', 'done')),
  note       text not null default '' check (char_length(note) <= 300),
  by         uuid references users (id) on delete set null,
  at         timestamptz not null default now()
);

create table settings (
  key        text primary key check (char_length(key) <= 60),
  value      jsonb not null,
  updated_by uuid references users (id) on delete set null,
  updated_at timestamptz not null default now()
);

/* ----------------------------------------------------------------- exports */

create table export_schedules (
  id         uuid primary key default gen_random_uuid(),
  every      text not null check (every in ('day', 'week', 'month')),
  areas      text[] not null check (cardinality(areas) > 0),
  days       integer not null check (days between 1 and 400),
  active     boolean not null default true,
  next_at    timestamptz not null,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table exports (
  id         uuid primary key default gen_random_uuid(),
  schedule_id uuid references export_schedules (id) on delete set null,
  areas      text[] not null,
  from_day   date not null,
  to_day     date not null,
  /** `blocked`: the check found something that must not leave. The file no longer exists then. */
  status     text not null check (status in ('ready', 'blocked', 'failed', 'deleted')),
  size       integer not null default 0,
  sha256     text not null default '',
  findings   jsonb not null default '[]',
  app_version text not null,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index exports_list_idx on exports (created_at desc);

create table export_tokens (
  id         uuid primary key default gen_random_uuid(),
  label      text not null check (char_length(label) between 2 and 60),
  token_hash bytea not null unique,
  created_by uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  uses       integer not null default 0
);

/* ----------------------------------------------- existing tables, modules */

alter table modules drop constraint modules_id_check;
alter table modules add constraint modules_id_check check (id in ('communities', 'trust', 'safe-zone', 'signal', 'games', 'private-images', 'support', 'newsletter', 'wishes', 'insights'));

alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('mention', 'reply', 'report', 'proposal', 'appeal', 'sanction', 'security', 'rank', 'event', 'game', 'role', 'room', 'access', 'ticket', 'wish', 'news'));

/* ------------------------------------------------------- older app versions */

-- After a rollback version 0.8.3 runs on this database. It does not know the new roles and kinds of
-- notices and would stumble over them, so the database keeps them from connections that do not say
-- they understand them (see `server/src/db.ts`).
create function knows_platform() returns boolean language sql stable parallel safe as $$ select coalesce(current_setting('onyviq.platform', true), '') = '1' $$;

alter policy role_grants_known on role_grants using (
  (knows_spaces() or (scope_kind <> 'area' and role <> 'trustreviewer'))
  and (knows_platform() or role not in ('mailagent', 'privacyofficer', 'securityofficer', 'analyst', 'newseditor')));
alter table notices enable row level security;
create policy notices_known on notices using (knows_platform() or kind not in ('ticket', 'wish', 'news'));
