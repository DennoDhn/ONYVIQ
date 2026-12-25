-- Version 0.7: passkeys, notices, recognition, community events, monitoring, Signal, games.

/* --------------------------------------------------------------- passkeys */

create table passkeys (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users (id) on delete cascade,
  credential_id bytea not null unique check (octet_length(credential_id) between 16 and 1023),
  /** SubjectPublicKeyInfo, DER. A public key: nothing secret is stored. */
  public_key    bytea not null,
  algorithm     integer not null check (algorithm in (-7, -8, -257)),
  sign_count    bigint not null default 0,
  synced        boolean not null default false,
  label         text not null check (char_length(label) between 1 and 40),
  created_at    timestamptz not null default now(),
  used_at       timestamptz
);
create index passkeys_user_idx on passkeys (user_id);
-- Removing a passkey also ends the sessions that were opened with it.
alter table sessions add column passkey_id uuid references passkeys (id) on delete cascade;
create index sessions_passkey_idx on sessions (passkey_id) where passkey_id is not null;

/* ---------------------------------------------------------------- notices */

create table notices (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references users (id) on delete cascade,
  kind       text not null check (kind in ('mention', 'reply', 'report', 'proposal', 'appeal', 'sanction', 'security', 'rank', 'event', 'game', 'role')),
  actor_id   uuid references users (id),
  message_id uuid references messages (id) on delete cascade,
  text       text not null default '' check (char_length(text) <= 400),
  url        text not null default '',
  created_at timestamptz not null default now(),
  seen_at    timestamptz
);
create index notices_user_idx on notices (user_id, id desc);
create index notices_message_idx on notices (message_id) where message_id is not null;
create index notices_age_idx on notices (created_at);

/* ------------------------------------------------------------- onboarding */

alter table profiles add column welcomed_at timestamptz;
-- Everybody who already has an account knows the app.
update profiles set welcomed_at = now();

/* ------------------------------------------------------------ recognition */

-- One row per reviewed contribution. Message counts, presence and streaks never appear here.
create table reputation_events (
  user_id    uuid not null references users (id) on delete cascade,
  kind       text not null check (kind in ('helpful-thanks', 'reviewed-contribution', 'event-hosted')),
  /** Who said thanks, or what was reviewed. One entry per source and day. */
  source     text not null,
  day        date not null default current_date,
  granted_by uuid references users (id),
  reason     text,
  primary key (user_id, kind, source, day)
);
create index reputation_source_idx on reputation_events (source);

/* ------------------------------------------------------- community events */

create table community_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 3 and 60),
  description text not null default '' check (char_length(description) <= 280),
  room_id     text not null references rooms (id),
  host_id     uuid references users (id),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      text not null default 'submitted' check (status in ('submitted', 'approved', 'cancelled')),
  created_by  uuid references users (id),
  decided_by  uuid references users (id),
  reminded_at timestamptz,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index community_events_time_idx on community_events (starts_at) where status = 'approved';
create table event_reminders (
  event_id uuid not null references community_events (id) on delete cascade,
  user_id  uuid not null references users (id) on delete cascade,
  primary key (event_id, user_id)
);
create index event_reminders_user_idx on event_reminders (user_id);

/* ------------------------------------------------------------- monitoring */

-- Faults, counted per day. No person, no address, no message text.
create table error_reports (
  day         date not null default current_date,
  source      text not null check (source in ('app', 'server')),
  fingerprint text not null,
  message     text not null,
  place       text not null default '',
  version     text not null default '',
  count       integer not null default 1,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  primary key (day, source, fingerprint)
);
-- One line every five minutes, for the course of memory and load over days.
create table ops_samples (
  at           timestamptz primary key default now(),
  rss_mb       integer not null,
  heap_mb      integer not null,
  connections  integer not null,
  loop_p99_ms  real not null,
  messages     integer not null,
  errors       integer not null,
  dropped      integer not null,
  db_mb        integer not null
);

/* ----------------------------------------------------------------- signal */

create table signal_regions (
  id       text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name     text not null check (char_length(name) between 2 and 60),
  position integer not null default 100
);
alter table signal_items drop constraint signal_items_kind_check;
alter table signal_items add constraint signal_items_kind_check check (kind in ('report', 'notice', 'traffic', 'event', 'community'));
alter table signal_items
  add column place text,
  add column starts_at timestamptz,
  add column expires_at timestamptz,
  add column correction text,
  add column review_note text,
  add column created_at timestamptz not null default now(),
  add constraint signal_items_region_fk foreign key (region) references signal_regions (id),
  -- Traffic news and dates grow old: without an end they are never published.
  add constraint signal_items_expiry check (status not in ('published', 'corrected') or kind not in ('traffic', 'event') or expires_at is not null),
  -- News needs a source, always.
  add constraint signal_items_source check (status not in ('published', 'corrected') or kind not in ('report', 'notice', 'traffic') or jsonb_array_length(sources) > 0);
create index signal_items_feed_idx on signal_items (published_at desc) where status in ('published', 'corrected', 'retracted');

/* ------------------------------------------------------------------ games */

create table game_matches (
  id          uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  game        text not null,
  player_a    uuid not null references users (id) on delete cascade,
  player_b    uuid not null references users (id) on delete cascade,
  status      text not null default 'invited' check (status in ('invited', 'active', 'finished', 'declined', 'cancelled')),
  moves       smallint[] not null default '{}',
  winner_id   uuid references users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (player_a <> player_b)
);
create unique index game_matches_open_idx on game_matches (conversation_id) where status in ('invited', 'active');
create index game_matches_a_idx on game_matches (player_a);
create index game_matches_b_idx on game_matches (player_b);
