-- Booking pay-down: an operator can have a share of each card booking pay
-- toward their monthly plan. The share is taken from the customer's card
-- payment (application fee) and credited to the operator's Storage Network
-- billing account, so it comes off their next plan charge. Shares stop once
-- they add up to that charge; after that, bookings are fee-free again.
-- (Replaces per-booking pricing: every business is on a flat plan.)

alter table public.tote_businesses
  add column if not exists paydown_percent smallint
  check (paydown_percent between 1 and 50);

-- When a booking's share (platform_fee_cents) was credited to the operator's
-- billing account, and when it was taken back (the booking was refunded).
alter table public.tote_business_bookings
  add column if not exists paydown_credited_at timestamptz,
  add column if not exists paydown_reversed_at timestamptz;

create index if not exists tote_business_bookings_paydown_idx
  on public.tote_business_bookings (business_id, paydown_credited_at)
  where platform_fee_cents > 0;
