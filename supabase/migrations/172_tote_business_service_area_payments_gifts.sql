-- ════════════════════════════════════════════════════════════════════════
-- 172 — Tote rental businesses: service area, online booking payments,
-- realtor closing-gift jobs
--
-- Service area: a home ZIP + radius (same 5–85 mi scale as installers);
-- service_zips (from 171) holds the ZIPs inside it, computed by the app.
-- Unlike installer territories it isn't exclusive: businesses can overlap.
--
-- Payments: customers pay on the storefront by card, as a direct charge on
-- the business's own Stripe account (profiles.stripe_account_id, the same
-- Connect account installers use). No platform fee; the platform earns the
-- subscription. payments_enabled turns it on once Stripe can take charges.
--
-- Realtor gifts: an opted-in business (realtor_gifts_opt_in, from 171) joins
-- the routing pool beside installers, with its own tote stock and job cap so
-- an owner who is also an installer keeps their installer settings apart.
-- ════════════════════════════════════════════════════════════════════════

ALTER TABLE public.tote_businesses
  ADD COLUMN IF NOT EXISTS home_zip              text CHECK (home_zip IS NULL OR home_zip ~ '^\d{5}$'),
  ADD COLUMN IF NOT EXISTS service_radius_miles  int  NOT NULL DEFAULT 25 CHECK (service_radius_miles BETWEEN 5 AND 85),
  ADD COLUMN IF NOT EXISTS payments_enabled      boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gift_tote_stock       int  NOT NULL DEFAULT 0 CHECK (gift_tote_stock >= 0),
  ADD COLUMN IF NOT EXISTS gift_capacity         int  NOT NULL DEFAULT 3 CHECK (gift_capacity BETWEEN 0 AND 100);

-- Routing looks businesses up by covered ZIP.
CREATE INDEX IF NOT EXISTS idx_tote_businesses_service_zips ON public.tote_businesses USING gin (service_zips);

ALTER TABLE public.tote_business_bookings
  ADD COLUMN IF NOT EXISTS payment_status  text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'refunded')),
  ADD COLUMN IF NOT EXISTS stripe_checkout_session_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS stripe_payment_intent_id   text,
  ADD COLUMN IF NOT EXISTS paid_at                    timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_at                timestamptz;
