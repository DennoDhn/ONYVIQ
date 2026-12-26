-- 0.11: public pre-registration, controlled access to the community, founding campaign.
-- Only additions. An older version keeps working; accounts that still wait are held by `onyviq rollback`.

alter table users
  /** Set: registered in public, no access to the community yet. Null: full access, as every account before 0.11. */
  add column waiting_since timestamptz,
  add column preregistered_at timestamptz,
  add column released_at timestamptz,
  /** campaign: registered within the campaign. operator: added by hand. excluded: taken out by hand. */
  add column founding text check (founding in ('campaign', 'operator', 'excluded')),
  /** The rewards are given once. A reward taken back does not return by itself. */
  add column founding_granted_at timestamptz,
  add column start_mailed_at timestamptz;
create index users_waiting_idx on users (preregistered_at) where waiting_since is not null;
create index users_preregistered_idx on users (preregistered_at) where preregistered_at is not null;
create index users_founding_idx on users (founding) where founding in ('campaign', 'operator') and founding_granted_at is null;

-- The name now belongs to the campaign. Whoever has the earlier title keeps it under a name of its own,
-- and it is no longer given automatically.
update awards set name = 'Alpha-Mitglied', description = 'War schon in der geschlossenen Alpha dabei.', criteria = 'Konto aus der geschlossenen Alpha', rule = null, threshold = null
  where id = 'original-member' and name = 'Gründungsmitglied';
insert into awards (id, kind, name, description, criteria, glyph, rule, threshold, position) values
  ('founding-member', 'title', 'Gründungsmitglied', 'War vor dem ersten Tag dabei.', 'Vorregistrierung im Kampagnenzeitraum mit bestätigter E-Mail-Adresse', 'founding', null, null, 1),
  ('founding-seal', 'badge', 'Gründungssiegel', 'War vor dem ersten Tag dabei.', 'Vorregistrierung im Kampagnenzeitraum mit bestätigter E-Mail-Adresse', 'founding', null, null, 2)
  on conflict (id) do nothing;
