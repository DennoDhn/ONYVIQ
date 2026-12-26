-- Version 0.10: ModBOT, identity, personal dashboard, traffic, wider events, market.
-- Version 0.9.0 keeps running on this database (rollback), see the last part.

/* --------------------------------------------------------------- identity */

-- How somebody appears: chosen title, badges, frame and so on. Never looked at by a permission.
alter table profiles add column look jsonb not null default '{}';
alter table profiles add column level smallint not null default 1 check (level between 1 and 30);
-- A quiet time chosen by the person. It ends by itself; the lasting settings are not touched.
alter table profiles add column quiet jsonb;

-- Days of taking part, as a sum. Which days these were is not kept.
create table user_progress (
  user_id    uuid primary key references users (id) on delete cascade,
  days       integer not null default 0 check (days >= 0),
  /** Days in the month of `last_day`: a month counts up to a limit, so nobody has to be here daily. */
  month_days smallint not null default 0,
  last_day   date
);
insert into user_progress (user_id, days, month_days, last_day)
  select author_id, sum(least(n, 20))::int, (array_agg(least(n, 20) order by month desc))[1], max(last) from (
    select m.author_id, date_trunc('month', m.created_at at time zone 'Europe/Berlin') as month, count(distinct (m.created_at at time zone 'Europe/Berlin')::date) as n, max((m.created_at at time zone 'Europe/Berlin')::date) as last
      from messages m join rooms r on r.id = m.channel_id and r.area_id is null where m.author_id is not null and m.kind = 'user' group by 1, 2) x
  group by author_id;

alter table reputation_events drop constraint reputation_events_kind_check;
alter table reputation_events add constraint reputation_events_kind_check check (kind in ('helpful-thanks', 'reviewed-contribution', 'event-hosted', 'event-attended', 'idea-accepted'));

create table awards (
  id          text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  kind        text not null check (kind in ('title', 'badge')),
  name        text not null check (char_length(name) between 2 and 40),
  description text not null default '' check (char_length(description) <= 200),
  /** What has to be done, in words. Shown to everybody. */
  criteria    text not null default '' check (char_length(criteria) <= 200),
  glyph       text not null default 'star' check (glyph ~ '^[a-z-]{2,20}$'),
  /** Null: given by the team only. */
  rule        text check (rule in ('months', 'thankers', 'ideas', 'bugs', 'hosted', 'attended', 'first')),
  threshold   integer check (threshold between 1 and 100000),
  active      boolean not null default true,
  position    smallint not null default 100,
  updated_by  uuid references users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  check ((rule is null) = (threshold is null))
);
create table user_awards (
  user_id    uuid not null references users (id) on delete cascade,
  award_id   text not null references awards (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references users (id) on delete set null,
  reason     text not null default '' check (char_length(reason) <= 300),
  primary key (user_id, award_id)
);
create index user_awards_award_idx on user_awards (award_id);
create index user_awards_by_idx on user_awards (granted_by) where granted_by is not null;
insert into awards (id, kind, name, description, criteria, glyph, rule, threshold, position) values
  ('early-member', 'title', 'Von Beginn an', 'War schon in den ersten Wochen dabei.', 'Konto aus der Anfangszeit', 'dawn', null, null, 10),
  ('original-member', 'title', 'Gründungsmitglied', 'Gehört zu den ersten hundert Mitgliedern.', 'Unter den ersten 100 Konten', 'anchor', 'first', 100, 20),
  ('pioneer', 'title', 'Community-Pionier', 'Hat Neues ausprobiert und die Community mitgeprägt.', 'Vergibt das Team', 'compass', null, null, 30),
  ('veteran', 'title', 'Langjähriges Mitglied', 'Seit über einem Jahr dabei.', '12 Monate Mitgliedschaft', 'rings', 'months', 12, 40),
  ('top-helper', 'title', 'Helfende Hand', 'Viele verschiedene Menschen haben Danke gesagt.', 'Dank von 25 verschiedenen Mitgliedern', 'hand', 'thankers', 25, 50),
  ('community-hero', 'title', 'Community-Vorbild', 'Für besonderes Engagement.', 'Vergibt das Team', 'star', null, null, 60),
  ('lounge-legend', 'title', 'Raumlegende', 'Hat einen Raum über lange Zeit geprägt.', 'Vergibt das Team', 'arch', null, null, 70),
  ('night-owl', 'title', 'Nachteule', 'Im Nachtlicht zu Hause.', 'Vergibt das Team', 'moon', null, null, 80),
  ('founder', 'title', 'Gründung', 'Hat ONYVIQ aufgebaut.', 'Nicht erreichbar', 'gem', null, null, 90),
  ('nordlicht', 'title', 'Nordlicht', 'Bringt den Norden in die Community.', 'Vergibt das Team', 'aurora', null, null, 100),
  ('ideengeber', 'badge', 'Ideengeber', 'Eine Idee wurde aufgegriffen.', '1 angenommener Vorschlag', 'idea', 'ideas', 1, 110),
  ('bugfinder', 'badge', 'Bugfinder', 'Hat einen Fehler gemeldet, der behoben wurde.', '1 behobener Fehler', 'bug', 'bugs', 1, 120),
  ('danke', 'badge', 'Danke', 'Verschiedene Menschen fanden Beiträge hilfreich.', 'Dank von 5 verschiedenen Mitgliedern', 'hand', 'thankers', 5, 130),
  ('dabei', 'badge', 'Dabei gewesen', 'Hat an Veranstaltungen teilgenommen.', '3 Veranstaltungen', 'flag', 'attended', 3, 140),
  ('gastgeber', 'badge', 'Gastgeber', 'Hat eine Veranstaltung ausgerichtet.', '1 ausgerichtete Veranstaltung', 'door', 'hosted', 1, 150),
  ('regional', 'badge', 'Regionales Engagement', 'Setzt sich für die eigene Gegend ein.', 'Vergibt das Team', 'pin', null, null, 160);
insert into user_awards (user_id, award_id) select p.user_id, t from profiles p join users u on u.id = p.user_id and u.status <> 'deleted', unnest(p.titles) t join awards a on a.id = t on conflict do nothing;
update profiles set look = jsonb_build_object('title', title) where title is not null;

/* -------------------------------------------------------------- dashboard */

create table user_dashboards (
  user_id    uuid primary key references users (id) on delete cascade,
  layout     jsonb not null,
  updated_at timestamptz not null default now()
);

/* ----------------------------------------------------------------- ModBOT */

-- Differences from the general setting, per room.
create table room_modbot (
  room_id      text primary key references rooms (id) on delete cascade,
  active       boolean not null default true,
  hints        boolean not null default true,
  commands_off text[] not null default '{}',
  updated_by   uuid references users (id) on delete set null,
  updated_at   timestamptz not null default now()
);

-- What a rule noticed in an open room. The text is not copied, only which message it was about.
create table mod_signals (
  id         bigint generated always as identity primary key,
  room_id    text not null references rooms (id) on delete cascade,
  rule       text not null check (rule in ('flood', 'repeat', 'link', 'insult', 'threat', 'heated')),
  user_id    uuid not null references users (id) on delete cascade,
  message_id uuid references messages (id) on delete set null,
  step       smallint not null check (step between 1 and 4),
  /** Counts and limits only, e.g. "3 gleiche Nachrichten in 10 Minuten". */
  detail     text not null default '' check (char_length(detail) <= 200),
  status     text not null default 'told' check (status in ('told', 'open', 'case', 'dismissed')),
  handled_by uuid references users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index mod_signals_open_idx on mod_signals (created_at) where status = 'open';
create index mod_signals_user_idx on mod_signals (user_id);
create index mod_signals_room_idx on mod_signals (room_id, created_at);
create index mod_signals_message_idx on mod_signals (message_id) where message_id is not null;
create index mod_signals_by_idx on mod_signals (handled_by) where handled_by is not null;

-- Changes to the built-in help, and articles of the team. Every version stays readable.
create table knowledge_articles (
  id         text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  area       text not null check (area ~ '^[a-z]{2,20}$'),
  title      text not null check (char_length(title) between 3 and 80),
  body       text not null check (char_length(body) between 10 and 2000),
  words      text not null default '' check (char_length(words) <= 300),
  route      text not null default '' check (route ~ '^(/[a-z0-9/-]{0,60})?$'),
  status     text not null default 'published' check (status in ('published', 'hidden')),
  version    integer not null default 1,
  updated_by uuid references users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create table knowledge_versions (
  article_id text not null references knowledge_articles (id) on delete cascade,
  version    integer not null,
  title      text not null,
  body       text not null,
  words      text not null default '',
  route      text not null default '',
  status     text not null,
  by         uuid references users (id) on delete set null,
  at         timestamptz not null default now(),
  primary key (article_id, version)
);

/* ---------------------------------------------------------------- reports */

-- Events, listings and traffic reports are reported like messages and handled in the same cases.
alter table cases add column object_type text check (object_type in ('event', 'listing', 'traffic'));
alter table cases add column object_id uuid;
alter table cases add constraint cases_object_check check ((object_type is null) = (object_id is null));
drop index cases_dedupe_idx;
create unique index cases_dedupe_idx on cases (reporter_id, subject_id, coalesce(message_id, object_id, '00000000-0000-0000-0000-000000000000'), category) where status <> 'resolved';

/* ---------------------------------------------------------------- traffic */

create table traffic_reports (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('jam', 'roadworks', 'closure', 'disruption', 'transit', 'hazard', 'notice')),
  region      text not null check (region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'),
  place       text not null check (char_length(place) between 3 and 80),
  details     text not null default '' check (char_length(details) <= 400),
  /** `official`: entered by the team from a named public source. Everything else is an observation. */
  source      text not null default 'member' check (source in ('member', 'official')),
  source_name text not null default '' check (char_length(source_name) <= 80),
  source_url  text not null default '' check (source_url = '' or source_url like 'https://%'),
  status      text not null default 'active' check (status in ('active', 'over', 'removed')),
  author_id   uuid references users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  told_at     timestamptz,
  check (source = 'member' or source_name <> '')
);
create index traffic_active_idx on traffic_reports (region, expires_at) where status = 'active';
create index traffic_author_idx on traffic_reports (author_id) where author_id is not null;
create table traffic_votes (
  report_id uuid not null references traffic_reports (id) on delete cascade,
  user_id   uuid not null references users (id) on delete cascade,
  still     boolean not null,
  at        timestamptz not null default now(),
  primary key (report_id, user_id)
);
create index traffic_votes_user_idx on traffic_votes (user_id);

/* ----------------------------------------------------------------- events */

alter table community_events alter column room_id drop not null;
alter table community_events drop constraint community_events_description_check;
alter table community_events add constraint community_events_description_check check (char_length(description) <= 2000);
alter table community_events
  add column audience  text not null default 'room' check (audience in ('public', 'community', 'room', 'commercial')),
  add column category  text not null default 'treffen' check (category ~ '^[a-z]{3,20}$'),
  add column region    text check (region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'),
  add column place     text not null default '' check (char_length(place) <= 120),
  add column link      text not null default '' check (link = '' or link like 'https://%'),
  /** Who offers it. Compulsory for commercial events, which are labelled as such. */
  add column provider  text not null default '' check (char_length(provider) <= 120),
  add column changed_at timestamptz,
  add column note      text not null default '' check (char_length(note) <= 300),
  add constraint community_events_where_check check (room_id is not null or audience <> 'room'),
  add constraint community_events_commercial_check check (audience <> 'commercial' or provider <> '');
create table event_guests (
  event_id uuid not null references community_events (id) on delete cascade,
  user_id  uuid not null references users (id) on delete cascade,
  state    text not null check (state in ('going', 'saved')),
  at       timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_guests_user_idx on event_guests (user_id);

/* ----------------------------------------------------------------- market */

create table listings (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('offer', 'request', 'ad')),
  category     text not null check (category ~ '^[a-z]{3,20}$'),
  title        text not null check (char_length(title) between 5 and 80),
  body         text not null check (char_length(body) between 10 and 2000),
  price        text not null default '' check (char_length(price) <= 40),
  region       text check (region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'),
  city         text not null default '' check (char_length(city) <= 60),
  /** Advertising names who pays for it. */
  provider     text not null default '' check (char_length(provider) <= 200),
  link         text not null default '' check (link = '' or link like 'https://%'),
  status       text not null default 'review' check (status in ('review', 'active', 'paused', 'ended', 'rejected')),
  reason       text not null default '' check (char_length(reason) <= 300),
  author_id    uuid not null references users (id) on delete cascade,
  decided_by   uuid references users (id) on delete set null,
  days         smallint not null default 30 check (days between 1 and 90),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  starts_at    timestamptz,
  expires_at   timestamptz,
  check (kind <> 'ad' or provider <> ''),
  check (status <> 'active' or expires_at is not null),
  /** Nobody releases their own advertising. */
  check (kind <> 'ad' or decided_by is distinct from author_id)
);
create index listings_active_idx on listings (kind, starts_at desc) where status = 'active';
create index listings_author_idx on listings (author_id);
create index listings_decided_idx on listings (decided_by) where decided_by is not null;

/* ------------------------------------------------------ modules and notices */

alter table modules drop constraint modules_id_check;
alter table modules add constraint modules_id_check check (id in ('communities', 'trust', 'safe-zone', 'signal', 'games', 'private-images', 'support', 'newsletter', 'wishes', 'insights', 'modbot', 'traffic', 'market', 'ads'));
alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('mention', 'reply', 'report', 'proposal', 'appeal', 'sanction', 'security', 'rank', 'event', 'game', 'role', 'room', 'access', 'ticket', 'wish', 'news', 'traffic', 'market'));

/* ------------------------------------------------------- older app versions */

-- After a rollback version 0.9.0 runs on this database. It knows neither events without a room nor the
-- new kinds of notices, so the database keeps them from connections that do not say they do.
create function knows_companion() returns boolean language sql stable parallel safe as $$ select coalesce(current_setting('onyviq.companion', true), '') = '1' $$;
alter policy notices_known on notices using ((knows_platform() or kind not in ('ticket', 'wish', 'news')) and (knows_companion() or kind not in ('traffic', 'market')));
alter policy community_events_known on community_events using ((knows_spaces() or exists (select 1 from rooms r where r.id = room_id)) and (knows_companion() or room_id is not null));
