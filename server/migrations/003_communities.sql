-- Version 0.8: theme worlds, room types, proofs and access, protected areas, module switches.

/* ---------------------------------------------------------------- modules */

-- Switched off here = off, whatever the configuration allows. Never the other way round.
create table modules (
  id         text primary key check (id in ('communities', 'trust', 'safe-zone', 'signal', 'games', 'private-images')),
  enabled    boolean not null,
  reason     text not null default '',
  updated_by uuid references users (id),
  updated_at timestamptz not null default now()
);

/* --------------------------------------------------------- protected areas */

create table areas (
  id          text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name        text not null check (char_length(name) between 3 and 60),
  description text not null default '' check (char_length(description) <= 400),
  status      text not null default 'closed' check (status in ('closed', 'open')),
  /** What applicants are told about the procedure. Written by the operator, empty until then. */
  admission   text not null default '' check (char_length(admission) <= 1500),
  requires    text[] not null default '{}' check (requires <@ array['email', 'adult', 'identity']),
  member_days integer not null default 365 check (member_days between 1 and 1095),
  /** Reference to the documented organisational, technical and legal release. */
  release_note text not null default '' check (char_length(release_note) <= 400),
  updated_at  timestamptz not null default now()
);

create table area_members (
  area_id     text not null references areas (id),
  user_id     uuid not null references users (id) on delete cascade,
  status      text not null check (status in ('active', 'excluded')),
  since       timestamptz not null default now(),
  expires_at  timestamptz,
  reminded_at timestamptz,
  /** Protective by default, changeable by the person at any time. */
  use_alias     boolean not null default true,
  no_requests   boolean not null default true,
  /** The person has read the notes on limits of confidentiality and chosen the settings. */
  confirmed_at  timestamptz,
  primary key (area_id, user_id)
);
create index area_members_user_idx on area_members (user_id);

-- Kept when an account is erased (without the person), so old posts never fall back to the account.
create table area_aliases (
  id       uuid primary key default gen_random_uuid(),
  area_id  text not null references areas (id),
  user_id  uuid references users (id) on delete set null,
  name     text not null check (char_length(name) between 3 and 20),
  name_key text not null,
  hue      smallint not null default 40,
  changed_at timestamptz not null default now(),
  unique (area_id, name_key),
  unique (area_id, user_id)
);

/* ----------------------------------------------------- topics and templates */

create table room_templates (
  id          text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name        text not null check (char_length(name) between 3 and 40),
  description text not null default '' check (char_length(description) <= 280),
  kind        text not null check (kind in ('open', 'moderated', 'invite', 'private', 'protected', 'verified', 'event')),
  rules       text[] not null default '{}',
  consent     boolean not null default false,
  requires    text[] not null default '{}' check (requires <@ array['email', 'adult', 'identity']),
  slow_mode   integer not null default 0 check (slow_mode between 0 and 3600),
  max_length  integer not null default 500 check (max_length between 50 and 2000),
  position    integer not null default 100
);

-- Two levels: a theme world (no parent) and its topics. A topic gets a room when there is demand.
create table topics (
  id          text primary key check (id ~ '^t-[a-z0-9-]{2,40}$'),
  parent_id   text references topics (id),
  area_id     text references areas (id),
  name        text not null check (char_length(name) between 3 and 40),
  description text not null default '' check (char_length(description) <= 280),
  glyph       text not null default '◇' check (char_length(glyph) between 1 and 4),
  hue         smallint not null default 40,
  position    integer not null default 100,
  status      text not null default 'active' check (status in ('active', 'hidden')),
  /** Following says something about health, views or life situation: explained to members, never shown to others. */
  sensitive   boolean not null default false,
  template_id text not null default 'offen' references room_templates (id)
);
create index topics_parent_idx on topics (parent_id);

create table topic_follows (
  user_id    uuid not null references users (id) on delete cascade,
  topic_id   text not null references topics (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
create index topic_follows_topic_idx on topic_follows (topic_id);

/* ------------------------------------------------------------------ rooms */

alter table rooms
  add column kind         text not null default 'open' check (kind in ('open', 'moderated', 'invite', 'private', 'protected', 'verified', 'event')),
  add column topic_id     text references topics (id),
  add column area_id      text references areas (id),
  add column requires     text[] not null default '{}' check (requires <@ array['email', 'adult', 'identity']),
  add column consent      boolean not null default false,
  add column opens_at     timestamptz,
  add column closes_at    timestamptz,
  /** Never archived for being quiet. */
  add column permanent    boolean not null default false,
  add column active_since timestamptz not null default now(),
  add constraint rooms_event_end check (kind <> 'event' or closes_at is not null),
  add constraint rooms_verified_requires check (kind <> 'verified' or cardinality(requires) > 0),
  add constraint rooms_period check (opens_at is null or closes_at is null or closes_at > opens_at),
  add constraint rooms_global_open check (id <> 'global' or (kind = 'open' and area_id is null and cardinality(requires) = 0));
create index rooms_topic_idx on rooms (topic_id);

alter table room_members
  add column notify       text not null default 'mentions' check (notify in ('all', 'mentions', 'none')),
  add column consented_at timestamptz;
create index room_members_all_idx on room_members (room_id) where notify = 'all';

-- Individual clearance for one room. Separate from membership and from every proof.
create table room_access (
  id         uuid primary key default gen_random_uuid(),
  room_id    text not null references rooms (id),
  user_id    uuid not null references users (id) on delete cascade,
  via        text not null check (via in ('request', 'invite', 'assignment')),
  granted_by uuid references users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  reminded_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references users (id),
  check (granted_by is distinct from user_id)
);
create unique index room_access_active_idx on room_access (room_id, user_id) where revoked_at is null;
create index room_access_user_idx on room_access (user_id);

alter table room_proposals
  add column topic_id text references topics (id),
  add column kind text not null default 'open' check (kind in ('open', 'moderated', 'invite', 'private', 'protected', 'event'));

/* ------------------------------------------------------------------ trust */

-- Only the result of a check: no document, no picture, no date of birth, no legal name.
create table trust_proofs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  kind        text not null check (kind in ('adult', 'identity')),
  provider    text not null,
  /** Opaque receipt of the provider, for questions about a check. */
  reference   text not null default '' check (char_length(reference) <= 200),
  created_at  timestamptz not null default now(),
  valid_until timestamptz not null,
  reminded_at timestamptz,
  revoked_at  timestamptz,
  revoked_by  uuid references users (id)
);
create unique index trust_proofs_active_idx on trust_proofs (user_id, kind) where revoked_at is null;

create table access_requests (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users (id) on delete cascade,
  kind       text not null check (kind in ('proof', 'room', 'area')),
  /** Kind of proof, room id or area id. */
  target     text not null,
  note       text not null default '' check (char_length(note) <= 500),
  status     text not null default 'open' check (status in ('open', 'approved', 'rejected', 'withdrawn')),
  decided_by uuid references users (id),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (decided_by is distinct from user_id)
);
create unique index access_requests_open_idx on access_requests (user_id, kind, target) where status = 'open';
create index access_requests_list_idx on access_requests (created_at) where status = 'open';

-- Every decision about access, with its reason and at most one complaint. The general audit log
-- only refers to the id, so that it never tells who wanted access to what.
create table access_decisions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  kind        text not null check (kind in ('proof', 'room', 'area')),
  target      text not null,
  outcome     text not null check (outcome in ('granted', 'rejected', 'revoked', 'excluded', 'expired')),
  reason      text not null default '' check (char_length(reason) <= 300),
  decided_by  uuid references users (id),
  created_at  timestamptz not null default now(),
  valid_until timestamptz,
  complaint         text check (char_length(complaint) between 10 and 1000),
  complaint_at      timestamptz,
  complaint_status  text check (complaint_status in ('open', 'upheld', 'overturned')),
  complaint_answer  text check (char_length(complaint_answer) <= 300),
  complaint_by      uuid references users (id),
  complaint_done_at timestamptz,
  check (decided_by is distinct from user_id),
  check (complaint_by is null or (complaint_by is distinct from decided_by and complaint_by is distinct from user_id))
);
create index access_decisions_user_idx on access_decisions (user_id, created_at desc);
create index access_decisions_complaint_idx on access_decisions (complaint_at) where complaint_status = 'open';

/* ------------------------------------------------------- existing tables */

alter table messages add column alias_id uuid references area_aliases (id);
alter table reactions add column alias_id uuid references area_aliases (id);
-- Decision from a protected room: its reason stays with those who may read there.
alter table sanctions add column sealed_room text references rooms (id);

alter table notices add column room_id text references rooms (id);
alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('mention', 'reply', 'report', 'proposal', 'appeal', 'sanction', 'security', 'rank', 'event', 'game', 'role', 'room', 'access'));
create index notices_room_idx on notices (room_id) where room_id is not null;

alter table role_grants drop constraint role_grants_scope_kind_check;
alter table role_grants add constraint role_grants_scope_kind_check check (scope_kind in ('global', 'room', 'region', 'case', 'location', 'area'));

/* -------------------------------------------------------- help in distress */

create table help_offers (
  id       text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name     text not null check (char_length(name) between 3 and 80),
  text     text not null default '' check (char_length(text) <= 280),
  phone    text not null default '' check (char_length(phone) <= 40),
  url      text not null default '' check (url = '' or url ~ '^https://'),
  position integer not null default 100
);
insert into help_offers (id, name, text, phone, url, position) values
  ('notruf', 'Polizei', 'Bei akuter Gefahr.', '110', '', 1),
  ('rettung', 'Feuerwehr und Rettungsdienst', 'Bei medizinischen Notfällen.', '112', '', 2),
  ('gewalt-frauen', 'Hilfetelefon „Gewalt gegen Frauen“', 'Rund um die Uhr, kostenlos, anonym und in vielen Sprachen.', '116 016', 'https://www.hilfetelefon.de', 3),
  ('telefonseelsorge', 'TelefonSeelsorge', 'Rund um die Uhr, kostenlos und anonym.', '0800 111 0 111', 'https://www.telefonseelsorge.de', 4);

/* ---------------------------------------------------------- initial content */

insert into room_templates (id, name, description, kind, rules, consent, slow_mode, max_length, position) values
  ('offen', 'Offener Raum', 'Für alle Mitglieder, ohne besondere Bedingungen.', 'open', array['Freundlich bleiben, auch bei verschiedener Meinung.', 'Beim Thema des Raums bleiben.'], false, 0, 500, 10),
  ('debatte', 'Moderierte Debatte', 'Für strittige Themen. Dieselben Regeln für alle Positionen.', 'moderated', array['Zur Sache sprechen, nicht zur Person.', 'Behauptungen belegen oder als Meinung kennzeichnen.', 'Keine Herabsetzung von Gruppen, keine Aufrufe zu Straftaten.', 'Keine Partei- oder Kampagnenwerbung.', 'Moderiert wird das Verhalten, nicht die Meinung.'], true, 15, 1000, 20),
  ('austausch', 'Behutsamer Austausch', 'Für persönliche Erfahrungen, etwa zu Gesundheit und Familie.', 'moderated', array['Erfahrungen teilen, keine Diagnosen stellen.', 'Keine Empfehlungen zu Medikamenten oder Dosierungen.', 'Keine Angaben, an denen andere Personen erkennbar sind.', 'Kein Ersatz für ärztliche, therapeutische oder rechtliche Beratung.'], true, 0, 1000, 30),
  ('hilfe', 'Fragen und Hilfe', 'Mitglieder helfen Mitgliedern.', 'open', array['Es gibt keine dummen Fragen.', 'Hilfe unter Mitgliedern ersetzt keine Fachberatung.', 'Keine Fernzugriffe, Passwörter oder Zahlungsdaten austauschen.'], false, 0, 1000, 40),
  ('finanzen', 'Beruf und Geld', 'Für Selbstständigkeit, Finanzen und Netzwerke.', 'moderated', array['Keine Anlageberatung und keine Gewinnversprechen.', 'Eigene Geschäftsinteressen offenlegen.', 'Keine Werbung, keine Schneeballsysteme.'], true, 0, 1000, 50),
  ('veranstaltung', 'Raum auf Zeit', 'Für einen Termin. Schließt danach von selbst.', 'event', array['Der Raum schließt nach dem Termin.'], false, 0, 500, 60),
  ('geladen', 'Nur mit Einladung', 'Sichtbar für alle, lesbar für Eingeladene.', 'invite', array['Inhalte bleiben im Raum.'], false, 0, 500, 70),
  ('privat', 'Privater Raum', 'Nur für Eingeladene sichtbar.', 'private', array['Inhalte bleiben im Raum.'], false, 0, 500, 80),
  ('geschuetzt', 'Geschützter Raum', 'Zutritt nach Anfrage und persönlicher Freigabe.', 'protected', array['Inhalte bleiben im Raum.', 'Respekt vor dem, was andere erzählen.'], true, 0, 1000, 90),
  ('schutzbereich', 'Gespräch im geschützten Bereich', 'Für die Räume der Safe Zone.', 'moderated', array['Was hier erzählt wird, bleibt hier.', 'Zuhören, nicht urteilen.', 'Keine Ratschläge ohne Bitte darum.', 'Bei akuter Gefahr: 110 oder 112.'], true, 0, 1000, 100);

insert into areas (id, name, description) values
  ('safe-zone', 'Safe Zone für Frauen', 'Ein eigener, moderierter Bereich für den Austausch unter Frauen. Der Zutritt wird persönlich geprüft.');

insert into topics (id, name, description, glyph, hue, position, template_id) values
  ('t-treffpunkt', 'Treffpunkt', 'Ankommen und reden, ohne festes Thema.', '◇', 32, 10, 'offen'),
  ('t-gesellschaft', 'Gesellschaft und Politik', 'Sachlich diskutieren, was uns alle angeht.', '§', 215, 20, 'debatte'),
  ('t-business', 'Business und Finanzen', 'Gründen, führen, wirtschaften.', '€', 45, 30, 'finanzen'),
  ('t-beruf', 'Beruf und Bildung', 'Arbeit, Ausbildung und Weiterkommen.', '✎', 25, 40, 'offen'),
  ('t-familie', 'Familie und Alltag', 'Was das Leben zu Hause ausmacht.', '⌂', 12, 50, 'offen'),
  ('t-gesundheit', 'Gesundheit und Wohlbefinden', 'Erfahrungen teilen, gut zu sich sein.', '✚', 150, 60, 'austausch'),
  ('t-technik', 'Technik und Digitalisierung', 'Vom ersten Handy bis zur eigenen Software.', '⌘', 205, 70, 'hilfe'),
  ('t-mobilitaet', 'Fahrzeuge und Mobilität', 'Auf zwei, vier oder vielen Rädern.', '⛭', 190, 80, 'offen'),
  ('t-freizeit', 'Freizeit und Unterhaltung', 'Spielen, hören, schauen, machen.', '♪', 300, 90, 'offen'),
  ('t-regional', 'Regionale Gemeinschaften', 'Menschen aus deiner Gegend.', '⚑', 175, 100, 'offen'),
  ('t-hilfe', 'Hilfe und Erfahrungsaustausch', 'Fragen stellen, Erfahrungen weitergeben.', '?', 60, 110, 'hilfe');
insert into topics (id, area_id, name, description, glyph, hue, position, sensitive, template_id) values
  ('t-safe-zone', 'safe-zone', 'Safe Zone für Frauen', 'Geschützter Austausch unter Frauen.', '❖', 330, 200, true, 'schutzbereich');

insert into topics (parent_id, id, name, position, sensitive) values
  ('t-gesellschaft', 't-politik', 'Politik', 1, true),
  ('t-gesellschaft', 't-miteinander', 'Gesellschaft', 2, false),
  ('t-gesellschaft', 't-wirtschaft', 'Wirtschaft', 3, false),
  ('t-gesellschaft', 't-aktuelles', 'Aktuelle Ereignisse', 4, false),
  ('t-gesellschaft', 't-diskussionen', 'Sachliche Diskussionen', 5, false),
  ('t-business', 't-selbststaendig', 'Selbstständigkeit', 1, false),
  ('t-business', 't-gruendung', 'Unternehmensgründung', 2, false),
  ('t-business', 't-unternehmertum', 'Unternehmertum', 3, false),
  ('t-business', 't-finanzen', 'Finanzen', 4, false),
  ('t-business', 't-netzwerke', 'Berufliche Netzwerke', 5, false),
  ('t-business', 't-geschaeftsideen', 'Geschäftsideen', 6, false),
  ('t-beruf', 't-ausbildung', 'Ausbildung', 1, false),
  ('t-beruf', 't-arbeit', 'Arbeit', 2, false),
  ('t-beruf', 't-karriere', 'Karriere', 3, false),
  ('t-beruf', 't-weiterbildung', 'Weiterbildung', 4, false),
  ('t-beruf', 't-beruf-austausch', 'Erfahrungsaustausch', 5, false),
  ('t-familie', 't-elternschaft', 'Elternschaft', 1, false),
  ('t-familie', 't-kinder', 'Kinder und Erziehung', 2, false),
  ('t-familie', 't-beziehungen', 'Beziehungen', 3, true),
  ('t-familie', 't-haushalt', 'Haushalt', 4, false),
  ('t-familie', 't-alltagsfragen', 'Alltagsfragen', 5, false),
  ('t-familie', 't-familie-hilfe', 'Gegenseitige Unterstützung', 6, false),
  ('t-gesundheit', 't-ernaehrung', 'Ernährung', 1, false),
  ('t-gesundheit', 't-fitness', 'Fitness', 2, false),
  ('t-gesundheit', 't-psyche', 'Psychische Gesundheit', 3, true),
  ('t-gesundheit', 't-entwicklung', 'Persönliche Entwicklung', 4, false),
  ('t-gesundheit', 't-gesundheit-austausch', 'Gesundheitlicher Erfahrungsaustausch', 5, true),
  ('t-technik', 't-ki', 'Künstliche Intelligenz', 1, false),
  ('t-technik', 't-computer', 'Computer', 2, false),
  ('t-technik', 't-programmierung', 'Programmierung', 3, false),
  ('t-technik', 't-smartphones', 'Smartphones', 4, false),
  ('t-technik', 't-smarthome', 'Smart Home', 5, false),
  ('t-technik', 't-projekte', 'Technische Projekte', 6, false),
  ('t-mobilitaet', 't-autos', 'Autos', 1, false),
  ('t-mobilitaet', 't-motorraeder', 'Motorräder', 2, false),
  ('t-mobilitaet', 't-fahrzeugtechnik', 'Fahrzeugtechnik', 3, false),
  ('t-mobilitaet', 't-verkehr', 'Verkehr', 4, false),
  ('t-mobilitaet', 't-unterwegs', 'Reisen und Mobilität', 5, false),
  ('t-freizeit', 't-gaming', 'Gaming', 1, false),
  ('t-freizeit', 't-minigames', 'Minigames', 2, false),
  ('t-freizeit', 't-sport', 'Sport', 3, false),
  ('t-freizeit', 't-musik', 'Musik', 4, false),
  ('t-freizeit', 't-filme', 'Filme und Serien', 5, false),
  ('t-freizeit', 't-hobbys', 'Hobbys', 6, false),
  ('t-freizeit', 't-reisen', 'Reisen', 7, false),
  ('t-freizeit', 't-humor', 'Humor', 8, false),
  ('t-regional', 't-nord', 'Norddeutschland', 1, false),
  ('t-regional', 't-bremen', 'Bremen', 2, false),
  ('t-regional', 't-hamburg', 'Hamburg', 3, false),
  ('t-regional', 't-niedersachsen', 'Niedersachsen', 4, false),
  ('t-regional', 't-schleswig-holstein', 'Schleswig-Holstein', 5, false),
  ('t-regional', 't-mecklenburg-vorpommern', 'Mecklenburg-Vorpommern', 6, false),
  ('t-hilfe', 't-fragen', 'Allgemeine Fragen', 1, false),
  ('t-hilfe', 't-erfahrungen', 'Persönliche Erfahrungen', 2, false),
  ('t-hilfe', 't-unterstuetzung', 'Praktische Unterstützung', 3, false),
  ('t-hilfe', 't-empfehlungen', 'Empfehlungen', 4, false),
  ('t-safe-zone', 't-sz-partnerschaft', 'Beziehungen und Partnerschaft', 1, true),
  ('t-safe-zone', 't-sz-familie', 'Familie und Mutterschaft', 2, true),
  ('t-safe-zone', 't-sz-gesundheit', 'Gesundheit und Wohlbefinden', 3, true),
  ('t-safe-zone', 't-sz-beruf', 'Beruf und Selbstständigkeit', 4, true),
  ('t-safe-zone', 't-sz-entwicklung', 'Persönliche Entwicklung', 5, true),
  ('t-safe-zone', 't-sz-sicherheit', 'Sicherheit und Belästigung', 6, true),
  ('t-safe-zone', 't-sz-gewalt', 'Gewalterfahrungen', 7, true),
  ('t-safe-zone', 't-sz-hilfe', 'Gegenseitige Unterstützung', 8, true),
  ('t-safe-zone', 't-sz-austausch', 'Vertraulicher Erfahrungsaustausch', 9, true),
  ('t-safe-zone', 't-sz-alltag', 'Alltag und Freizeit', 10, true);
update topics t set hue = p.hue, glyph = p.glyph, template_id = p.template_id, area_id = p.area_id from topics p where p.id = t.parent_id;
update topics set template_id = 'austausch' where id in ('t-kinder', 't-beziehungen', 't-elternschaft', 't-erfahrungen');
update topics set template_id = 'offen' where id in ('t-fitness', 't-ernaehrung');

update rooms set permanent = true, topic_id = case id when 'r-stammtisch' then 't-treffpunkt' when 'r-midnight' then 't-treffpunkt' when 'r-tech' then 't-technik' when 'r-music' then 't-musik' end
 where id in ('global', 'r-stammtisch', 'r-midnight', 'r-tech', 'r-music');
update rooms set topic_id = 't-treffpunkt' where topic_id is null and category = 'lounge';
update rooms set topic_id = 't-hilfe' where topic_id is null and category = 'topic';

/* ------------------------------------------------------- older app versions */

-- After a rollback, version 0.7 would run on this database without knowing protected rooms, and
-- would treat them as open. So the database itself withholds them from every connection that does
-- not say it understands them (see `server/src/db.ts`). A guard against old code, not a replacement
-- for the checks of the application: whoever holds the password of the role can set it as well.
create function knows_spaces() returns boolean language sql stable parallel safe as $$ select coalesce(current_setting('onyviq.spaces', true), '') = '1' $$;

alter table rooms enable row level security;
create policy rooms_known on rooms using (knows_spaces() or (kind in ('open', 'moderated', 'event') and area_id is null and cardinality(requires) = 0));
alter table cases enable row level security;
create policy cases_known on cases using (knows_spaces() or channel_id is null or not exists (select 1 from channels c where c.id = channel_id and c.kind = 'room') or exists (select 1 from rooms r where r.id = channel_id));
alter table community_events enable row level security;
create policy community_events_known on community_events using (knows_spaces() or exists (select 1 from rooms r where r.id = room_id));
alter table role_grants enable row level security;
create policy role_grants_known on role_grants using (knows_spaces() or (scope_kind <> 'area' and role <> 'trustreviewer'));
