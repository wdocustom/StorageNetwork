-- Tote rental businesses choose how they pay Storage Network: a monthly
-- plan ($119 city site / $89 own brand), or no monthly fee and 10% of each
-- booking, taken from the customer's card payment as it lands in the
-- business's Stripe account. Per-booking businesses must take card payments.

alter table public.tote_businesses
  add column if not exists billing text not null default 'monthly'
  check (billing in ('monthly', 'per_booking'));

-- What Storage Network took from a booking's payment (0 on monthly plans).
-- Refunds return it along with the payment.
alter table public.tote_business_bookings
  add column if not exists platform_fee_cents integer not null default 0
  check (platform_fee_cents >= 0);
