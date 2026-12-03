-- Intro offer (50% off for a new business's first 3 months) and the
-- once-per-quarter limit on switching between monthly and per-booking.
alter table tote_businesses
  -- Set at signup; null = no intro offer (businesses from before it)
  add column if not exists intro_ends_at timestamptz,
  -- When billing last changed (or first started); next change 3 months on
  add column if not exists billing_changed_at timestamptz;
