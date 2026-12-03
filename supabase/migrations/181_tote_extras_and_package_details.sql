-- Checkout extras (extra week, more totes, dolly, out-of-town…) defined by
-- each business, and richer packages (what's included, "Most popular").
alter table tote_businesses
  add column if not exists extras jsonb not null default '[]'::jsonb;

alter table tote_business_packages
  add column if not exists features text[] not null default '{}' check (cardinality(features) <= 8),
  add column if not exists featured boolean not null default false;

-- What the customer added at checkout: [{ name, unit_cents, qty }].
-- price_cents stays the booking's full total; tote_count and pickup_date
-- include any extra totes and weeks.
alter table tote_business_bookings
  add column if not exists extras jsonb not null default '[]'::jsonb,
  add column if not exists package_price_cents int;
