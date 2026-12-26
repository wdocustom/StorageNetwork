-- ════════════════════════════════════════════════════════════════════════
-- 252: The customer's rental page
--
-- 1. Change requests: a customer asks for other dates, another address or
--    more weeks; the business says yes or no. A yes changes the booking.
--    More weeks can cost money: added to a booking that isn't paid yet,
--    or paid on its own when it is.
-- 2. The packing list is free and belongs to the rental: tote_moves gets the
--    booking it's for. Its totes and items stay in the tables from 173.
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.tote_booking_changes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.tote_business_bookings(id) on delete cascade,
  business_id uuid not null references public.tote_businesses(id) on delete cascade,
  kind text not null check (kind in ('dates', 'address', 'longer')),
  -- What it would become. Null: stays as it is.
  delivery_date date,
  pickup_date date,
  delivery_window text check (char_length(delivery_window) <= 40),
  pickup_window text check (char_length(pickup_window) <= 40),
  delivery_address text check (char_length(delivery_address) <= 200),
  delivery_zip text check (delivery_zip ~ '^\d{5}$'),
  pickup_address text check (char_length(pickup_address) <= 200),
  pickup_zip text check (pickup_zip ~ '^\d{5}$'),
  add_days int not null default 0 check (add_days between 0 and 60),
  price_cents int not null default 0 check (price_cents between 0 and 1000000),
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'approved', 'declined', 'withdrawn')),
  reply text check (char_length(reply) <= 300),
  answered_at timestamptz,
  -- none: free, or added to the booking's own total. due: they pay it separately.
  payment text not null default 'none' check (payment in ('none', 'due', 'paid', 'refunded')),
  paid_at timestamptz,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  created_at timestamptz not null default now()
);
-- One question at a time per rental
create unique index if not exists tote_booking_changes_one_open on public.tote_booking_changes (booking_id) where status = 'open';
create index if not exists tote_booking_changes_booking on public.tote_booking_changes (booking_id, created_at desc);
create index if not exists tote_booking_changes_business on public.tote_booking_changes (business_id);
alter table public.tote_booking_changes enable row level security;

alter table public.tote_moves add column if not exists booking_id uuid references public.tote_business_bookings(id) on delete set null;
create unique index if not exists tote_moves_booking on public.tote_moves (booking_id) where booking_id is not null;
