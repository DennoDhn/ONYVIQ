-- ONYVIQ core schema. Migrations only move forward; expand first, remove in a later release.
-- Rights of the application role are set by the migration runner (server/src/migrate.ts).

create table users (
  id               uuid primary key default gen_random_uuid(),
  email            text,
  email_key        text unique,
  email_verified_at timestamptz,
  password_hash    text,
  status           text not null default 'active' check (status in ('active', 'deletion_pending', 'deleted')),
  adult_confirmed_at timestamptz,
  terms_version    text,
  terms_accepted_at timestamptz,
  role_checked_at  timestamptz,
  role_checked_by  uuid references users (id),
  totp_secret      text,
  totp_enabled_at  timestamptz,
  totp_last_step   bigint,
  recovery_hashes  text[] not null default '{}',
  created_at       timestamptz not null default now(),
  deletion_at      timestamptz,
  check (status = 'deleted' or (email is not null and password_hash is not null and adult_confirmed_at is not null))
);
create index users_deletion_idx on users (deletion_at) where status = 'deletion_pending';

create table profiles (
  user_id    uuid primary key references users (id),
  nick       text not null check (char_length(nick) between 3 and 40),
  nick_key   text not null unique,
  presence   text not null default 'online' check (presence in ('online', 'away', 'dnd', 'open', 'invisible')),
  interests  text[] not null default '{}',
  interests_visible boolean not null default true,
  rank       text not null default 'member',
  title      text,
  titles     text[] not null default '{early-member}',
  bio        text not null default '' check (char_length(bio) <= 400),
  hue        smallint not null default 40,
  prefs      jsonb not null default '{}',
  nick_changed_at timestamptz
);

create table sessions (
  id         uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  user_id    uuid not null references users (id) on delete cascade,
  mfa        boolean not null default false,
  device     text not null default '',
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions (user_id);
create index sessions_expiry_idx on sessions (expires_at);

create table email_tokens (
  token_hash bytea primary key,
  user_id    uuid not null references users (id) on delete cascade,
  purpose    text not null check (purpose in ('verify', 'reset')),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index email_tokens_user_idx on email_tokens (user_id);

create table invites (
  id         uuid primary key default gen_random_uuid(),
  code_hash  bytea not null unique,
  label      text not null default '',
  max_uses   integer not null default 1 check (max_uses between 1 and 500),
  uses       integer not null default 0 check (uses <= max_uses),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references users (id),
  created_at timestamptz not null default now()
);

-- Survives restarts on purpose: guessing limits must not reset with the process.
create table throttle (
  key          text primary key,
  hits         integer not null,
  window_ends  timestamptz not null
);

create table role_grants (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id),
  role       text not null,
  scope_kind text not null default 'global' check (scope_kind in ('global', 'room', 'region', 'case', 'location')),
  scope_id   text,
  probation  boolean not null default false,
  granted_by uuid references users (id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references users (id),
  check (granted_by is distinct from user_id)
);
create unique index role_grants_active_idx on role_grants (user_id, role, scope_kind, coalesce(scope_id, '')) where revoked_at is null;

-- One row per stream (room or conversation). Updating it serialises writers of that stream, so
-- `seq` (order) and `rev` (change counter) are gapless and commit in order.
create table channels (
  id       text primary key,
  kind     text not null check (kind in ('room', 'direct')),
  last_seq bigint not null default 0,
  last_rev bigint not null default 0
);

create table rooms (
  id          text primary key references channels (id),
  slug        text not null unique,
  name        text not null check (char_length(name) between 2 and 40),
  description text not null default '',
  category    text not null check (category in ('global', 'lounge', 'topic')),
  status      text not null default 'active' check (status in ('active', 'closed', 'archived')),
  slow_mode   integer not null default 0 check (slow_mode between 0 and 3600),
  max_length  integer not null default 500 check (max_length between 50 and 2000),
  hue         smallint not null default 40,
  glyph       text not null default '◇',
  host_id     uuid references users (id),
  rules       text[] not null default '{}',
  announcement text,
  position    integer not null default 100,
  created_at  timestamptz not null default now()
);

create table room_members (
  room_id   text not null references rooms (id),
  user_id   uuid not null references users (id),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on room_members (user_id);

create table room_favorites (
  room_id text not null references rooms (id),
  user_id uuid not null references users (id),
  primary key (user_id, room_id)
);

create table room_proposals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id),
  name        text not null,
  description text not null,
  status      text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  room_id     text references rooms (id),
  answer      text,
  decided_by  uuid references users (id),
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table conversations (
  id           uuid primary key default gen_random_uuid(),
  channel_id   text not null unique references channels (id) deferrable initially deferred,
  user_a       uuid not null references users (id),
  user_b       uuid not null references users (id),
  state        text not null default 'pending' check (state in ('pending', 'accepted', 'declined', 'ended')),
  requested_by uuid not null references users (id),
  note         text,
  requested_at timestamptz not null default now(),
  last_activity timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b)),
  unique (user_a, user_b)
);
create index conversations_b_idx on conversations (user_b);

create table conversation_members (
  conversation_id uuid not null references conversations (id) on delete cascade,
  user_id    uuid not null references users (id),
  favorite   boolean not null default false,
  archived   boolean not null default false,
  muted      boolean not null default false,
  images_allowed boolean not null default false,
  image_consent_asked boolean not null default false,
  read_seq   bigint not null default 0,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on conversation_members (user_id);

create table media (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references users (id),
  conversation_id uuid not null references conversations (id),
  bytes      integer not null,
  width      integer not null,
  height     integer not null,
  sha256     bytea not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index media_owner_idx on media (owner_id);

create table messages (
  id         uuid primary key default gen_random_uuid(),
  channel_id text not null references channels (id),
  seq        bigint not null,
  rev        bigint not null,
  author_id  uuid references users (id),
  client_id  text,
  kind       text not null default 'user' check (kind in ('user', 'system')),
  text       text not null,
  reply_to   uuid references messages (id) on delete set null,
  mentions   uuid[] not null default '{}',
  media_id   uuid references media (id),
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  deleted    text check (deleted in ('author', 'moderation')),
  check (deleted is null or (text = '' and media_id is null))
);
create unique index messages_seq_idx on messages (channel_id, seq);
create unique index messages_rev_idx on messages (channel_id, rev);
create unique index messages_client_idx on messages (author_id, client_id) where client_id is not null;
create index messages_author_idx on messages (author_id, created_at desc);
create index messages_reply_idx on messages (reply_to) where reply_to is not null;
create index messages_age_idx on messages (created_at);
create index messages_search_idx on messages using gin (to_tsvector('german', text)) where deleted is null;

create table reactions (
  message_id uuid not null references messages (id) on delete cascade,
  user_id    uuid not null references users (id),
  kind       text not null check (kind in ('like', 'sympathy', 'funny', 'helpful', 'respect')),
  primary key (message_id, user_id, kind)
);
create index reactions_user_idx on reactions (user_id);

create table saved_messages (
  user_id    uuid not null references users (id),
  message_id uuid not null references messages (id) on delete cascade,
  saved_at   timestamptz not null default now(),
  primary key (user_id, message_id)
);

create table blocks (
  user_id   uuid not null references users (id),
  target_id uuid not null references users (id),
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);
create index blocks_target_idx on blocks (target_id);

create table mutes (
  user_id   uuid not null references users (id),
  target_id uuid not null references users (id),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);

create table cases (
  id          uuid primary key default gen_random_uuid(),
  number      bigint generated always as identity unique,
  category    text not null,
  priority    text not null check (priority in ('low', 'normal', 'high', 'critical')),
  status      text not null default 'open' check (status in ('open', 'assigned', 'review', 'escalated', 'resolved')),
  reporter_id uuid not null references users (id),
  subject_id  uuid not null references users (id),
  message_id  uuid references messages (id) on delete set null,
  channel_id  text references channels (id),
  excerpt     text,
  note        text,
  assignee_id uuid references users (id),
  action      text,
  reason      text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  check (reporter_id <> subject_id)
);
create index cases_open_idx on cases (created_at desc) where status <> 'resolved';
create index cases_subject_idx on cases (subject_id);
create unique index cases_dedupe_idx on cases (reporter_id, subject_id, coalesce(message_id, '00000000-0000-0000-0000-000000000000'), category) where status <> 'resolved';

create table case_events (
  id       bigint generated always as identity primary key,
  case_id  uuid not null references cases (id) on delete cascade,
  at       timestamptz not null default now(),
  actor_id uuid references users (id),
  text     text not null
);
create index case_events_case_idx on case_events (case_id, id);

create table sanctions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id),
  kind       text not null check (kind in ('warn', 'removal', 'timeout', 'room-ban', 'restrict', 'suspend')),
  room_id    text references rooms (id),
  case_id    uuid references cases (id) on delete set null,
  reason     text not null check (char_length(reason) >= 8),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references users (id),
  seen_at    timestamptz,
  check ((kind = 'room-ban') = (room_id is not null)),
  check (kind <> 'timeout' or expires_at is not null)
);
create index sanctions_user_idx on sanctions (user_id) where revoked_at is null;

create table appeals (
  id          uuid primary key default gen_random_uuid(),
  sanction_id uuid not null unique references sanctions (id) on delete cascade,
  text        text not null,
  status      text not null default 'open' check (status in ('open', 'upheld', 'overturned')),
  answer      text,
  decided_by  uuid references users (id),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);

create table audit_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_roles text[] not null default '{}',
  permission  text not null,
  scope       jsonb not null default '{"kind":"global"}',
  action      text not null,
  object_type text not null,
  object_id   text not null,
  case_id     uuid,
  reason      text,
  outcome     text not null check (outcome in ('success', 'denied', 'error')),
  diff        jsonb
);
create index audit_events_at_idx on audit_events (at desc);

create function audit_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'audit_events is append-only';
end $$;
create trigger audit_append_only before update or delete on audit_events for each statement execute function audit_is_append_only();

create table push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id) on delete cascade,
  session_id uuid not null references sessions (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  time_zone  text not null default 'Europe/Berlin',
  created_at timestamptz not null default now()
);
create index push_user_idx on push_subscriptions (user_id);

-- Prepared, inactive module (feature flag `signal`).
create table signal_items (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('report', 'notice', 'event', 'community')),
  status       text not null default 'draft' check (status in ('draft', 'review', 'published', 'corrected', 'retracted')),
  title        text not null,
  body         text not null,
  region       text,
  sources      jsonb not null default '[]',
  author_id    uuid not null references users (id),
  reviewer_id  uuid references users (id),
  published_at timestamptz,
  updated_at   timestamptz not null default now(),
  check (reviewer_id is distinct from author_id),
  check (status not in ('published', 'corrected') or (reviewer_id is not null and published_at is not null))
);

-- People whose suspended account was deleted. Only a keyed hash is kept, never the address itself.
create table barred_identities (
  email_mac  bytea primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

insert into channels (id, kind) values ('global', 'room'), ('r-stammtisch', 'room'), ('r-midnight', 'room'), ('r-tech', 'room'), ('r-music', 'room');
insert into rooms (id, slug, name, description, category, hue, glyph, rules, position) values
  ('global', 'global', 'Global', 'Der große gemeinsame Chat.', 'global', 40, '◎', array['Respektvoll bleiben.', 'Keine privaten Kontaktdaten öffentlich teilen.', 'Keine Werbung, kein Spam.', 'Keine Bilder oder Videos im Global Chat.'], 0),
  ('r-stammtisch', 'der-stammtisch', 'Der Stammtisch', 'Ankommen, erzählen, zuhören.', 'lounge', 32, '◇', array['Jede Meinung darf an den Tisch – freundlich bleiben.'], 10),
  ('r-midnight', 'midnight-lounge', 'Midnight Lounge', 'Ruhige Gespräche, wenn die Stadt schläft.', 'lounge', 250, '☾', array['Leise Töne, gute Gespräche.'], 20),
  ('r-tech', 'technik-digitales', 'Technik & Digitales', 'Fragen zu Handy, PC und Internet.', 'topic', 205, '⌘', array['Hilfe unter Mitgliedern ersetzt keinen offiziellen Support.'], 30),
  ('r-music', 'musik', 'Musik', 'Von Vinyl bis Playlist.', 'topic', 300, '♪', '{}', 40);
