-- The Business Blueprint: a leveled playbook for new tote rental businesses.
alter table tote_businesses
  add column if not exists blueprint_claimed_at timestamptz,
  -- Steps the owner checked off (auto-checked steps are worked out live)
  add column if not exists blueprint_done text[] not null default '{}' check (cardinality(blueprint_done) <= 200);
