-- Demo totes for WDO Custom's tote manager (social-post screenshots).
-- Marked is_seed: they don't count toward "every tote must be scanned
-- before delivery" (only real totes switch that on), nor in admin or
-- network tote counts. Removed by supabase/seeds/remove-wdo-demo-seed.sql.
-- The rows themselves were inserted separately (codes come from the
-- platform serial sequence, encoded by src/lib/tote-codes.ts).

alter table public.totes add column if not exists is_seed boolean not null default false;
create index if not exists totes_seed_idx on public.totes (business_id) where is_seed;
