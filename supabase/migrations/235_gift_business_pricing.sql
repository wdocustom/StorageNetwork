-- Realtor closing gifts priced by the local tote rental business that
-- delivers them: its own price for that many totes and days (plus its own
-- delivery charge), paid to it in full, and Storage Network's 15% on top.
-- Snapshotted at checkout so later price changes don't rewrite a gift.
alter table tote_rental_gifts
  add column if not exists fulfiller_business_id uuid references tote_businesses(id) on delete set null,
  add column if not exists business_price_cents integer check (business_price_cents is null or business_price_cents >= 0),
  add column if not exists platform_fee_cents integer check (platform_fee_cents is null or platform_fee_cents >= 0),
  add column if not exists assign_attempted_at timestamptz;

create index if not exists tote_rental_gifts_unassigned_idx on tote_rental_gifts (status) where installer_id is null;
