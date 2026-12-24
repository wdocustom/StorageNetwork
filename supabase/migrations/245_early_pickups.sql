-- Early pickups (src/lib/tote-gear.ts): when a booking is short on totes,
-- dollies or a counted extra, a customer whose pickup is close to its
-- drop-off can be asked if they're ready early. Additive.

-- When we emailed this customer to ask (once per rental)
ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS early_pickup_asked_at timestamptz;

-- The business wants those emails sent on their own (daily job); off until it says so
ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS auto_early_pickup boolean NOT NULL DEFAULT false;
