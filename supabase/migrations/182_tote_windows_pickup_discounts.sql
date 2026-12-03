-- Delivery/pickup time windows, a separate pickup address, and discount
-- codes for tote rental bookings.
alter table tote_businesses
  add column if not exists time_windows text[] not null default '{}' check (cardinality(time_windows) <= 8);

alter table tote_business_bookings
  add column if not exists pickup_address text check (char_length(pickup_address) <= 200),
  add column if not exists pickup_zip text check (pickup_zip ~ '^\d{5}$'),
  add column if not exists delivery_window text check (char_length(delivery_window) <= 40),
  add column if not exists pickup_window text check (char_length(pickup_window) <= 40),
  add column if not exists discount_code text check (char_length(discount_code) <= 30),
  add column if not exists discount_cents int not null default 0 check (discount_cents >= 0);

-- A business's discount codes. Uses are counted from bookings, so a code's
-- limit holds without a counter to keep in sync.
create table if not exists tote_business_discounts (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references tote_businesses(id) on delete cascade,
  code          text not null check (code ~ '^[A-Z0-9-]{3,30}$'),
  percent_off   int check (percent_off between 1 and 100),
  amount_off_cents int check (amount_off_cents between 1 and 1000000),
  max_uses      int check (max_uses between 1 and 100000),
  expires_on    date,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off_cents is null)),
  unique (business_id, code)
);
alter table tote_business_discounts enable row level security;
create index if not exists idx_tote_bookings_discount on tote_business_bookings (business_id, discount_code) where discount_code is not null;
